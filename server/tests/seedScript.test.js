import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const serverDir = fileURLToPath(new URL('..', import.meta.url));

const runSeed = (args, envOverrides = {}) =>
  spawnSync(process.execPath, ['scripts/seed.js', ...args], {
    cwd: serverDir,
    env: { ...process.env, ...envOverrides },
    encoding: 'utf8',
    timeout: 30_000,
  });

describe('scripts/seed.js', () => {
  it('refuses to run without --yes and says what it would delete', () => {
    const result = runSeed([]);

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Refusing to seed without --yes/);
    expect(result.stderr).toMatch(/DELETES every service, deploy and incident/);
    expect(result.stderr).toContain('npm run seed -- --yes');
  });

  it('checks --yes before loading the environment, so it works with no config', () => {
    const result = runSeed([], { MONGODB_URI: '', NODE_ENV: '' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Refusing to seed without --yes/);
    expect(result.stderr).not.toMatch(/Invalid environment configuration/);
  });

  it('with --yes, still refuses in production before connecting', () => {
    const result = runSeed(['--yes'], { NODE_ENV: 'production' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/NODE_ENV is "production"/);
    expect(result.stdout).not.toMatch(/Seeding database/);
  });
});
