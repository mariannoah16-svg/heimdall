import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import setup, { DATA_ROOT } from './globalSetup.js';

async function startRun() {
  let uri;
  const teardown = await setup({ provide: (_key, value) => (uri = value) });
  return { uri, teardown };
}

describe('globalSetup', () => {
  it('keeps one run working while an overlapping run starts and finishes', async () => {
    const first = await startRun();
    try {
      const second = await startRun();
      await second.teardown();

      const connection = await mongoose
        .createConnection(first.uri, { serverSelectionTimeoutMS: 3000 })
        .asPromise();
      try {
        const result = await connection.db.collection('probe').insertOne({ ok: true });
        expect(result.acknowledged).toBe(true);
      } finally {
        await connection.close();
      }
    } finally {
      await first.teardown();
    }
  }, 60_000);

  it('clears the folder of a run whose process has ended', async () => {
    const { pid } = spawnSync(process.execPath, ['-e', '']);
    const stale = join(DATA_ROOT, `run-${pid}-stale`);
    await mkdir(stale, { recursive: true });

    const run = await startRun();
    await run.teardown();

    expect(existsSync(stale)).toBe(false);
  }, 60_000);
});
