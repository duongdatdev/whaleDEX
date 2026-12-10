import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { expect, it } from 'vitest';
import { buildApp } from './app.js';
import { createTestStore } from './test-store.js';

const origin = 'https://whaledex.test';
function cookie(value: string | string[] | undefined) {
  const token = String(value ?? '').split(';')[0];
  if (!token) throw new Error('Missing session cookie');
  return token;
}

it('requires a separate allowlisted admin signature and short, revocable session', async () => {
  const key = Ed25519Keypair.generate();
  const adminWallets = new Set([key.toSuiAddress()]);
  const store = createTestStore();
  let now = 1_000_000;
  const app = buildApp({}, undefined, { store, origin, now: () => now, adminWallets });
  try {
    const headers = { origin };
    const auth = async (path: string) => {
      const challenge = await app.inject({
        method: 'POST',
        url: path + '/challenge',
        headers,
        payload: { address: key.toSuiAddress() },
      });
      expect(challenge.statusCode).toBe(200);
      const { nonce, message } = challenge.json();
      const { signature } = await key.signPersonalMessage(new TextEncoder().encode(message));
      const verify = {
        method: 'POST' as const,
        url: path + '/verify',
        headers: { ...headers, cookie: cookie(challenge.headers['set-cookie']) },
        payload: { nonce, signature },
      };
      return { verify, message };
    };
    const outsider = await app.inject({
      method: 'POST',
      url: '/v1/admin/auth/challenge',
      headers,
      payload: { address: Ed25519Keypair.generate().toSuiAddress() },
    });
    expect(outsider.statusCode).toBe(403);
    const ordinary = await auth('/v1/auth');
    const ordinarySession = await app.inject(ordinary.verify);
    expect(ordinarySession.statusCode).toBe(200);
    const consoleFor = (value: string) =>
      app.inject({ url: '/v1/admin/console', headers: { cookie: value } });
    expect((await consoleFor(cookie(ordinarySession.headers['set-cookie']))).statusCode).toBe(401);
    const admin = await auth('/v1/admin/auth');
    expect(admin.message).toContain('administration session');
    const signed = await app.inject(admin.verify);
    expect(signed.statusCode).toBe(200);
    expect(signed.headers['set-cookie']).toMatch(
      /Path=\/api\/application\/admin; HttpOnly; SameSite=Strict; Secure; Max-Age=900/,
    );
    const token = cookie(signed.headers['set-cookie']);
    expect((await app.inject(admin.verify)).statusCode).toBe(401);
    expect((await consoleFor(token)).statusCode).toBe(200);
    adminWallets.clear();
    expect((await consoleFor(token)).statusCode).toBe(401);
    adminWallets.add(key.toSuiAddress());
    expect(
      (
        await app.inject({
          method: 'POST',
          url: '/v1/admin/auth/logout',
          headers: { origin, cookie: token },
        })
      ).statusCode,
    ).toBe(200);
    expect((await consoleFor(token)).statusCode).toBe(401);
    const fresh = await auth('/v1/admin/auth');
    const refreshed = await app.inject(fresh.verify);
    now += 900_001;
    expect((await consoleFor(cookie(refreshed.headers['set-cookie']))).statusCode).toBe(401);
  } finally {
    await app.close();
  }
});

it('publishes only approved content and records atomic versions and audit entries', async () => {
  const key = Ed25519Keypair.generate();
  const address = key.toSuiAddress();
  const app = buildApp({}, undefined, {
    store: createTestStore(),
    origin,
    adminWallets: new Set([address]),
  });
  try {
    const auth = '/v1/admin/auth';
    const challenge = await app.inject({
      method: 'POST',
      url: auth + '/challenge',
      headers: { origin },
      payload: { address },
    });
    const { nonce, message } = challenge.json();
    const { signature } = await key.signPersonalMessage(new TextEncoder().encode(message));
    const verified = await app.inject({
      method: 'POST',
      url: auth + '/verify',
      headers: { origin, cookie: cookie(challenge.headers['set-cookie']) },
      payload: { nonce, signature },
    });
    expect(verified.statusCode).toBe(200);
    const headers = { origin, cookie: cookie(verified.headers['set-cookie']) };
    const fields = {
      title: 'Bảo trì Testnet',
      kind: 'Cập nhật',
      excerpt: 'Bản cập nhật thử nghiệm',
      body: 'Nội dung thông báo.',
    };
    const write = (payload: Record<string, unknown>, from = origin) =>
      app.inject({
        method: 'POST',
        url: '/v1/admin/announcements',
        headers: { ...headers, origin: from },
        payload,
      });
    const publicFeed = () => app.inject('/v1/announcements');
    expect(await write({ action: 'create', fields }, 'https://different.test')).toHaveProperty(
      'statusCode',
      403,
    );
    const draft = await write({ action: 'create', fields });
    expect(draft.statusCode).toBe(200);
    expect((await publicFeed()).json()).toEqual({ items: [] });
    const { id, version } = draft.json().items[0];
    const publish = await write({ action: 'publish', id, version });
    expect(publish.statusCode).toBe(200);
    const publicPost = (await publicFeed()).json();
    expect(publicPost.items).toHaveLength(1);
    expect(publicPost.items[0]).toMatchObject(fields);
    expect(publicPost.items[0]).not.toHaveProperty('updatedAt');
    expect((await write({ action: 'edit', id, version, fields })).statusCode).toBe(409);
    const archive = await write({ action: 'archive', id, version: 2 });
    expect(archive.statusCode).toBe(200);
    expect((await publicFeed()).json()).toEqual({ items: [] });
    expect(archive.json().audit).toMatchObject([
      { action: 'archive', actor: address },
      { action: 'publish', actor: address },
      { action: 'create', actor: address },
    ]);
    const restore = await write({ action: 'restore', id, version: 3 });
    expect(restore.json().items[0].status).toBe('draft');
  } finally {
    await app.close();
  }
});

it('does not expose admin endpoints without an administrator configured', async () => {
  const app = buildApp({}, undefined, { store: createTestStore() });
  try {
    expect((await app.inject('/v1/admin/console')).statusCode).toBe(404);
    expect((await app.inject('/v1/announcements')).json()).toEqual({ items: [] });
  } finally {
    await app.close();
  }
});

it('limits repeated admin authentication requests and recovers after a minute', async () => {
  const address = Ed25519Keypair.generate().toSuiAddress();
  let time = 100000;
  const app = buildApp({}, undefined, {
    store: createTestStore(),
    origin,
    now: () => time,
    adminWallets: new Set([address]),
  });
  try {
    const input = {
      method: 'POST' as const,
      url: '/v1/admin/auth/challenge',
      headers: { origin },
      payload: { address },
    };
    for (let index = 0; index < 30; index++) expect((await app.inject(input)).statusCode).toBe(200);
    expect((await app.inject(input)).statusCode).toBe(429);
    time += 60_000;
    expect((await app.inject(input)).statusCode).toBe(200);
  } finally {
    await app.close();
  }
});
