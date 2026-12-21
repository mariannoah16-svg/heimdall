import { z } from 'zod';

export const INGEST_TOKEN_MIN_LENGTH = 24;

const GENERATE_TOKEN_HINT =
  'generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"';

// An empty value (e.g. `INGEST_TOKEN=` copied from .env.example) means "not set".
const emptyAsUnset = (value) => (value === '' ? undefined : value);

const positiveInt = (fallback) =>
  z.preprocess(emptyAsUnset, z.coerce.number().int().positive().default(fallback));

const envSchema = z
  .object({
    // Default to production so a missing NODE_ENV never exposes stack traces.
    NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
    PORT: positiveInt(3000),
    MONGODB_URI: z
      .string({ error: 'MONGODB_URI is required (set it in .env; see .env.example)' })
      .min(1, 'MONGODB_URI is required (set it in .env; see .env.example)'),
    INGEST_TOKEN: z.preprocess(
      emptyAsUnset,
      z
        .string()
        .min(
          INGEST_TOKEN_MIN_LENGTH,
          `INGEST_TOKEN must be at least ${INGEST_TOKEN_MIN_LENGTH} characters; ${GENERATE_TOKEN_HINT}`,
        )
        .optional(),
    ),
    RATE_LIMIT_INGEST_PER_MIN: positiveInt(600),
    RATE_LIMIT_WRITE_PER_MIN: positiveInt(60),
    // Only the exact words, so a typo stops start-up instead of silently picking one.
    DEMO_MODE: z.preprocess(
      emptyAsUnset,
      z
        .enum(['true', 'false'], { error: 'DEMO_MODE must be "true" or "false"' })
        .default('false')
        .transform((value) => value === 'true'),
    ),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV === 'production' && !cfg.INGEST_TOKEN) {
      ctx.addIssue({
        code: 'custom',
        path: ['INGEST_TOKEN'],
        message: `INGEST_TOKEN is required when NODE_ENV=production; ${GENERATE_TOKEN_HINT}`,
      });
    }
  });

/**
 * Validate an environment object. Returns zod's safeParse result so callers
 * (and tests) can inspect failures without the process exiting.
 */
export function parseEnv(source) {
  return envSchema.safeParse(source);
}

const result = parseEnv(process.env);

if (!result.success) {
  console.error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  process.exit(1);
}

/** Validated, read-only environment. Parsed once at import time. */
export const env = Object.freeze(result.data);

export const isProduction = env.NODE_ENV === 'production';
