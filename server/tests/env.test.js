import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

const URI = 'mongodb://127.0.0.1:27017/heimdall';
const TOKEN = 'a'.repeat(32);

const issuesFor = (result, key) =>
  result.error.issues.filter((issue) => issue.path[0] === key).map((issue) => issue.message);

describe('parseEnv', () => {
  it('defaults NODE_ENV to production when it is not set', () => {
    const result = parseEnv({ MONGODB_URI: URI, INGEST_TOKEN: TOKEN });

    expect(result.success).toBe(true);
    expect(result.data.NODE_ENV).toBe('production');
  });

  it('refuses production without INGEST_TOKEN', () => {
    const result = parseEnv({ NODE_ENV: 'production', MONGODB_URI: URI });

    expect(result.success).toBe(false);
    expect(issuesFor(result, 'INGEST_TOKEN').join('\n')).toMatch(/INGEST_TOKEN is required/);
  });

  it('refuses an unset NODE_ENV (production) without INGEST_TOKEN', () => {
    const result = parseEnv({ MONGODB_URI: URI });

    expect(result.success).toBe(false);
    expect(issuesFor(result, 'INGEST_TOKEN')).toHaveLength(1);
  });

  it.each(['development', 'test'])('allows %s without INGEST_TOKEN', (NODE_ENV) => {
    const result = parseEnv({ NODE_ENV, MONGODB_URI: URI });

    expect(result.success).toBe(true);
    expect(result.data.INGEST_TOKEN).toBeUndefined();
  });

  it('treats an empty INGEST_TOKEN as unset', () => {
    expect(parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI, INGEST_TOKEN: '' }).data
      .INGEST_TOKEN).toBeUndefined();
    expect(parseEnv({ NODE_ENV: 'production', MONGODB_URI: URI, INGEST_TOKEN: '' }).success)
      .toBe(false);
  });

  it('rejects a token shorter than 24 characters', () => {
    const result = parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI, INGEST_TOKEN: 'short' });

    expect(result.success).toBe(false);
    expect(issuesFor(result, 'INGEST_TOKEN').join('\n')).toMatch(/at least 24 characters/);
  });

  it('accepts a production config with a token', () => {
    const result = parseEnv({ NODE_ENV: 'production', MONGODB_URI: URI, INGEST_TOKEN: TOKEN });

    expect(result.success).toBe(true);
    expect(result.data.INGEST_TOKEN).toBe(TOKEN);
  });

  it.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['true', true],
  ])('reads DEMO_MODE=%s as %s', (DEMO_MODE, expected) => {
    const result = parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI, DEMO_MODE });

    expect(result.data.DEMO_MODE).toBe(expected);
  });

  it('rejects any other DEMO_MODE', () => {
    const result = parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI, DEMO_MODE: 'yes' });

    expect(result.success).toBe(false);
    expect(issuesFor(result, 'DEMO_MODE')).toEqual(['DEMO_MODE must be "true" or "false"']);
  });

  it('defaults the rate limits to 600 and 60 per minute', () => {
    const result = parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI });

    expect(result.data.RATE_LIMIT_INGEST_PER_MIN).toBe(600);
    expect(result.data.RATE_LIMIT_WRITE_PER_MIN).toBe(60);
  });

  it('reads the rate limits from strings and rejects non-positive values', () => {
    const ok = parseEnv({
      NODE_ENV: 'development',
      MONGODB_URI: URI,
      RATE_LIMIT_INGEST_PER_MIN: '1200',
      RATE_LIMIT_WRITE_PER_MIN: '30',
    });
    expect(ok.data).toMatchObject({ RATE_LIMIT_INGEST_PER_MIN: 1200, RATE_LIMIT_WRITE_PER_MIN: 30 });

    const bad = parseEnv({ NODE_ENV: 'development', MONGODB_URI: URI, RATE_LIMIT_WRITE_PER_MIN: '0' });
    expect(bad.success).toBe(false);
    expect(issuesFor(bad, 'RATE_LIMIT_WRITE_PER_MIN')).toHaveLength(1);
  });
});
