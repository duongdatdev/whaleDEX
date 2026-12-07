import { z } from 'zod';
import { announcementCategorySchema, announcementSchema } from './demo-content.js';

export const announcementFieldsSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    kind: announcementCategorySchema,
    excerpt: z.string().trim().min(1).max(240),
    body: z.string().trim().min(1).max(4000),
  })
  .strict();

const revision = { id: z.uuid(), version: z.number().int().positive() };
export const announcementCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), fields: announcementFieldsSchema }).strict(),
  z.object({ action: z.literal('edit'), ...revision, fields: announcementFieldsSchema }).strict(),
  z.object({ action: z.enum(['publish', 'archive', 'restore']), ...revision }).strict(),
]);

export const adminAnnouncementSchema = announcementFieldsSchema.extend({
  id: z.uuid(),
  version: z.number().int().positive(),
  status: z.enum(['draft', 'published', 'archived']),
  updatedAt: z.number().int().nonnegative(),
  publishedAt: z.number().int().nonnegative().nullable(),
});

export const adminHistoryEntrySchema = z.object({
  id: z.uuid(),
  action: z.enum(['create', 'edit', 'publish', 'archive', 'restore']),
  actor: z.string().regex(/^0x[a-f0-9]{64}$/),
  title: z.string().min(1).max(120),
  at: z.number().int().nonnegative(),
});

export const adminConsoleSchema = z.object({
  items: z.array(adminAnnouncementSchema).max(100),
  audit: z.array(adminHistoryEntrySchema).max(200),
});

export const publishedAnnouncementsSchema = z.object({
  items: z.array(announcementSchema).max(100),
});

export type AdminConsole = z.infer<typeof adminConsoleSchema>;
export type AdminAnnouncement = z.infer<typeof adminAnnouncementSchema>;
export type AnnouncementCommand = z.infer<typeof announcementCommandSchema>;
