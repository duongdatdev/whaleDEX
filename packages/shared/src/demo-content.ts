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
export const leaderboardPeriodSchema = z.enum(['7', '30']);
export const leaderboardSortSchema = z.enum(['equity', 'pnl', 'roi', 'volume']);
export const leaderboardRowSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  rank: z.number().int().positive(),
  equity: z.number().finite().nonnegative(),
  pnl: z.number().finite(),
  roi: z.number().finite(),
  volume: z.number().finite().nonnegative(),
});
export const leaderboardResponseSchema = z.object({
  mode: z.literal('demo'),
  source: z.literal('seeded'),
  period: leaderboardPeriodSchema,
  unit: z.literal('DBUSDC'),
  rows: z.array(leaderboardRowSchema).max(20),
  total: z.number().int().nonnegative(),
  nextCursor: z.string().nullable(),
});
export type LeaderboardResponse = z.infer<typeof leaderboardResponseSchema>;
