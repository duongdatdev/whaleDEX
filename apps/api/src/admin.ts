import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import {
  adminConsoleSchema,
  announcementCategorySchema,
  announcementCommandSchema,
  publishedAnnouncementsSchema,
  type AdminConsole,
  type AnnouncementCommand,
} from '@whaledex/shared';
import { z } from 'zod';
import type { DocumentStore } from './db.js';
import { serviceError, type SessionService } from './sessions.js';
import { parseBody, registerWalletSession } from './wallet-session.js';

const namespace = 'admin_content';
const key = 'announcements';
const empty: AdminConsole = { items: [], audit: [] };

function applyAnnouncement(
  state: AdminConsole,
  command: AnnouncementCommand,
  actor: string,
  at: number,
) {
  let title: string;
  if (command.action === 'create') {
    if (state.items.length >= 100) throw serviceError(409, 'Announcement capacity reached');
    title = command.fields.title;
    state.items.unshift({
      ...command.fields,
      id: randomUUID(),
      version: 1,
      status: 'draft',
      updatedAt: at,
      publishedAt: null,
    });
  } else {
    const item = state.items.find(({ id }) => id === command.id);
    if (!item) throw serviceError(404, 'Announcement not found');
    if (item.version !== command.version)
      throw serviceError(409, 'Announcement changed. Refresh and retry.');
    const requiredStatus =
      command.action === 'publish'
        ? 'draft'
        : command.action === 'archive'
          ? 'published'
          : command.action === 'restore'
            ? 'archived'
            : 'draft';
    if (item.status !== requiredStatus) throw serviceError(409, 'Invalid announcement transition');
    if (command.action === 'edit') Object.assign(item, command.fields);
    if (command.action === 'publish') Object.assign(item, { status: 'published', publishedAt: at });
    if (command.action === 'archive') item.status = 'archived';
    if (command.action === 'restore') Object.assign(item, { status: 'draft', publishedAt: null });
    item.version += 1;
    item.updatedAt = at;
    title = item.title;
  }
  state.audit.unshift({ id: randomUUID(), action: command.action, actor, title, at });
  state.audit.length = Math.min(state.audit.length, 200);
  return adminConsoleSchema.parse(state);
}

export function registerAdmin(
  app: FastifyInstance,
  {
    store,
    sessions,
    origin,
    now,
    adminWallets,
  }: {
    store?: DocumentStore;
    sessions: SessionService | null;
    origin: string;
    now: () => number;
    adminWallets?: ReadonlySet<string>;
  },
) {
  app.get('/v1/announcements', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    const { category } = parseBody(
      z.object({ category: announcementCategorySchema.optional() }).strict(),
      request.query,
    );
    if (!store) throw serviceError(503, 'Announcements unavailable');
    const state = await store.get<AdminConsole>(namespace, key);
    return publishedAnnouncementsSchema.parse({
      items: (state?.items ?? [])
        .filter(
          (item) =>
            item.status === 'published' &&
            item.publishedAt !== null &&
            (!category || category === item.kind),
        )
        .sort((a, b) => b.publishedAt! - a.publishedAt!)
        .map(({ id, title, kind, excerpt, body, publishedAt }) => ({
          id,
          title,
          kind,
          excerpt,
          body,
          date: new Date(publishedAt!).toISOString().slice(0, 10),
        })),
    });
  });

  if (!store || !sessions || !adminWallets?.size) return;
  const url = new URL(origin);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    url.origin !== origin ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
  )
    throw new Error('Admin APP_ORIGIN must be an HTTPS origin or local loopback');
  const readAdmin = registerWalletSession(app, {
    store,
    sessions,
    origin,
    now,
    administrator: adminWallets,
  });

  void app.register(async (admin) => {
    const actors = new WeakMap<object, string>();
    admin.addHook('onRequest', async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      if (request.method !== 'GET' && request.method !== 'HEAD')
        sessions.requireSameOrigin(request);
      const session = await readAdmin(request);
      if (!session) throw serviceError(401, 'Admin session required');
      actors.set(request, session.address);
    });
    admin.get('/v1/admin/console', async () =>
      adminConsoleSchema.parse((await store.get(namespace, key)) ?? empty),
    );
    admin.post('/v1/admin/announcements', { bodyLimit: 32768 }, async (request) => {
      const command = parseBody(announcementCommandSchema, request.body);
      const actor = actors.get(request);
      if (!actor) throw serviceError(401, 'Admin session required');
      return store.update(namespace, key, empty, (state) =>
        applyAnnouncement(state, command, actor, now()),
      );
    });
  });
}
