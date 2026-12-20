import { mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

// <repo>/.cache/mongodb-data, resolved from this file so it's the same on every
// machine and in CI. .cache/ is git-ignored. Keeping the data here instead of the
// OS temp folder means mongod checks free space on the repo's drive.
const DB_PATH = fileURLToPath(new URL('../../.cache/mongodb-data', import.meta.url));

async function clearDbPath() {
  // Retries cover Windows briefly holding file handles after mongod exits.
  await rm(DB_PATH, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/** Starts one in-memory MongoDB for the whole run and shares its URI with test files. */
export default async function setup(project) {
  // Clear leftovers from an interrupted run, then start from an empty folder.
  await clearDbPath();
  await mkdir(DB_PATH, { recursive: true });

  const mongod = await MongoMemoryServer.create({ instance: { dbPath: DB_PATH } });
  project.provide('mongoUri', mongod.getUri());

  return async () => {
    await mongod.stop();
    await clearDbPath();
  };
}
