import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  MONGODB_URI: z
    .string({ error: 'MONGODB_URI is required (set it in .env; see .env.example)' })
    .min(1, 'MONGODB_URI is required (set it in .env; see .env.example)'),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  process.exit(1);
}

/** Validated, read-only environment. Parsed once at import time. */
export const env = Object.freeze(result.data);

export const isProduction = env.NODE_ENV === 'production';
