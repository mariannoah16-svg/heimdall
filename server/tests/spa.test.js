import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

// A stand-in client build, so this doesn't depend on `npm run build` having run.
let clientDist;
let app;

beforeAll(async () => {
  clientDist = await mkdtemp(join(tmpdir(), 'heimdall-dist-'));
  await mkdir(join(clientDist, 'assets'));
  await writeFile(join(clientDist, 'index.html'), '<!doctype html><div id="root"></div>');
  await writeFile(join(clientDist, 'assets', 'index-abc123.js'), 'console.log(1)');
  app = createApp({ serveClient: true, clientDist });
});

afterAll(async () => {
  // Unset if an earlier hook failed; rm(undefined) would hide the real error.
  if (clientDist) await rm(clientDist, { recursive: true, force: true });
});

describe('serving the client (production mode)', () => {
  it.each(['/', '/incidents/0123456789abcdef01234567', '/deploys?service=x'])(
    'serves index.html for the client route %s',
    async (path) => {
      const res = await request(app).get(path);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/text\/html/);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.text).toContain('<div id="root">');
    },
  );

  it('serves hashed assets with a long cache lifetime', async () => {
    const res = await request(app).get('/assets/index-abc123.js');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('still answers unknown /api routes with a JSON 404, not index.html', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('still serves the API', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('answers a missing asset with a 404, not index.html', async () => {
    const res = await request(app).get('/assets/missing-999.js');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('outside production', () => {
  it('does not serve the client', async () => {
    const res = await request(createApp({ serveClient: false, clientDist })).get('/');

    expect(res.status).toBe(404);
  });
});
