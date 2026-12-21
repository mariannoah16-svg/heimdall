import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

// <repo>/.cache/mongodb-data, resolved from this file so it's the same on every
// machine and in CI. .cache/ is git-ignored. Keeping the data here instead of the
// OS temp folder means mongod checks free space on the repo's drive.
//
// Each run gets its own run-<pid>-… folder inside it: deleting a folder that another
// run's mongod is using makes that mongod abort.
export const DATA_ROOT = fileURLToPath(new URL('../../.cache/mongodb-data', import.meta.url));

async function removeDir(dir) {
  // Retries cover Windows briefly holding file handles after mongod exits.
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

function isRunning(pid) {
  try {
    process.kill(pid, 0); // Signal 0 only checks that the process exists.
    return true;
  } catch (err) {
    return err.code === 'EPERM'; // It exists but belongs to another user.
  }
}

/** Removes folders left by interrupted runs, never one whose run is still going. */
async function clearStaleRuns() {
  for (const name of await readdir(DATA_ROOT)) {
    const pid = Number(/^run-(\d+)-/.exec(name)?.[1]);
    if (pid && !isRunning(pid)) await removeDir(join(DATA_ROOT, name));
  }
}

/** Starts one in-memory MongoDB for the whole run and shares its URI with test files. */
export default async function setup(project) {
  await mkdir(DATA_ROOT, { recursive: true });
  await clearStaleRuns();
  const dbPath = await mkdtemp(join(DATA_ROOT, `run-${process.pid}-`));

  const mongod = await MongoMemoryServer.create({ instance: { dbPath } });
  project.provide('mongoUri', mongod.getUri());

  return async () => {
    await mongod.stop();
    await removeDir(dbPath);
  };
}
