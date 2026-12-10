import { z } from 'zod';
import { suiNetworkEnvSchema, suiGrpcUrlSchema, suiGrpcTimeoutEnvSchema } from '@whaledex/shared';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  APP_ORIGIN: z.string().url().default('http://localhost:3000'),
  ADMIN_WALLET_ADDRESSES: z
    .string()
    .default('')
    .transform((value) =>
      value.trim()
        ? [...new Set(value.split(',').map((address) => address.trim().toLowerCase()))]
        : [],
    )
    .pipe(z.array(z.string().regex(/^0x[a-f0-9]{64}$/)).max(20)),
  DATABASE_URL: z
    .string()
    .url()
    .refine((url) => /^postgres(?:ql)?:/.test(url))
    .optional(),
  DEFAULT_SUI_NETWORK: suiNetworkEnvSchema,
  SUI_GRPC_URL: suiGrpcUrlSchema.optional(),
  SUI_GRPC_TIMEOUT_MS: suiGrpcTimeoutEnvSchema,
});

export function parseEnv(input: NodeJS.ProcessEnv) {
  const result = envSchema.safeParse(input);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path.join('.')).join(', ');
    throw new Error(`Invalid environment variables: ${fields}`);
  }
  return result.data;
}
