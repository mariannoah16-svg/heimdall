import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.js'],
    setupFiles: ['./tests/setup.js'],
    // One in-memory MongoDB is shared by all test files, so they run one at a time.
    fileParallelism: false,
    // env.js needs these at import time. Tests connect to the in-memory server
    // themselves (tests/setup.js), so this URI is never dialled.
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://placeholder.invalid/heimdall-test',
      // Test-only value; tests send it via tests/helpers.js.
      INGEST_TOKEN: 'test-ingest-token-0123456789abcdef',
      // High enough that ordinary suites never see 429; tests/rateLimit.test.js
      // builds apps with low limits of its own.
      RATE_LIMIT_INGEST_PER_MIN: '100000',
      RATE_LIMIT_WRITE_PER_MIN: '100000',
    },
    // The first run downloads a mongod binary.
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
