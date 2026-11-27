import { z } from 'zod';
export const announcementCategorySchema = z.enum(['Niêm yết', 'Ngừng niêm yết', 'Cập nhật']);
export const announcementSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  kind: announcementCategorySchema,
  date: z.iso.date(),
  excerpt: z.string().min(1),
  body: z.string().min(1),
});
export const announcementsResponseSchema = z.object({
  mode: z.literal('demo'),
  source: z.literal('seeded'),
  items: z.array(announcementSchema).max(100),
});
