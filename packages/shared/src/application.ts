import { z } from 'zod';

export const createAlertSchema = z
  .object({ direction: z.enum(['above', 'below']), target: z.number().finite().positive() })
  .strict();
export const alertSchema = createAlertSchema.extend({
  id: z.string().uuid(),
  createdAt: z.number().nonnegative(),
  hit: z.object({ time: z.number().nonnegative(), price: z.number().positive() }).optional(),
});
export const alertResponseSchema = z.object({
  alerts: z.array(alertSchema),
  persistent: z.literal(true),
});
export type ApplicationAlert = z.infer<typeof alertSchema>;
