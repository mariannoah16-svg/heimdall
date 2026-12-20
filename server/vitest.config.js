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
    },
    // The first run downloads a mongod binary.
    hookTimeout: 120_000,
    testTimeout: 15_000,
  },
});
