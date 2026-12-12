import { z } from 'zod';

export const storageStateSchema = z.enum([
  'ready',
  'not_configured',
  'connecting',
  'unavailable',
  'migration_failed',
]);
export type StorageState = z.infer<typeof storageStateSchema>;

export const storageStatusResponseSchema = z.object({
  storage: z.object({ status: storageStateSchema }),
});
export type StorageStatusResponse = z.infer<typeof storageStatusResponseSchema>;
