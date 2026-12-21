import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { Deploy } from '../src/models/Deploy.js';
import { findLatestSuspects } from '../src/services/correlation.service.js';

const MIN = 60 * 1000;
const COUNT = 5000;
// One incident every 10 s, all on one service: the worst case for matching, because
// every deploy belongs to the same group.
const T = Date.now() - COUNT * 10 * 1000;
const at = (i) => new Date(T + i * 10 * 1000);

describe('board matching at scale', () => {
  it(`matches ${COUNT} incidents to ${COUNT} deploys quickly and correctly`, async () => {
    await Deploy.insertMany(
      Array.from({ length: COUNT }, (_unused, i) => ({
        service: 'checkout-api',
        version: `v${i}`,
        commitSha: 'abcdef1',
        author: 'sam',
        deployedAt: new Date(at(i).getTime() - 3 * MIN),
      })),
    );
    const incidents = Array.from({ length: COUNT }, (_unused, i) => ({
      _id: `i${i}`,
      service: 'checkout-api',
      firstSeenAt: at(i),
    }));

    const started = performance.now();
    const suspects = await findLatestSuspects(incidents);
    const elapsed = performance.now() - started;

    // Deploy i is 3 minutes (18 steps of 10 s) before incident i, so the newest deploy
    // not after incident i is deploy i + 18.
    const wrong = incidents.filter((_incident, i) => {
      const newest = Math.min(i + 18, COUNT - 1);
      return suspects.get(`i${i}`)?.version !== `v${newest}`;
    });
    expect(wrong).toEqual([]);
    // Includes the database query. Scanning the deploys for each incident took over 3 s.
    expect(elapsed).toBeLessThan(500);
  }, 60_000);
});
