import { env } from '../src/config/env.js';

/** The ingest token from vitest.config.js, as the header alert/deploy senders use. */
export const ingestAuth = Object.freeze({ Authorization: `Bearer ${env.INGEST_TOKEN}` });
