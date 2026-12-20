import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app, { createApp } from '../src/app.js';

const clientDist = fileURLToPath(new URL('../../client/dist', import.meta.url));
const hasBuild = existsSync(join(clientDist, 'index.html'));

const cspOf = (res) =>
  Object.fromEntries(
    res.headers['content-security-policy']
      .split(';')
      .map((part) => part.trim().split(/\s+/))
      .map(([name, ...values]) => [name, values]),
  );

describe('security headers', () => {
  it('sends a CSP with default-src self on API responses', async () => {
    const res = await request(app).get('/api/health');
    const csp = cspOf(res);

    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp).not.toHaveProperty('upgrade-insecure-requests');
  });

  it('sends the other helmet headers', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('sends the headers on error responses too', async () => {
    const res = await request(app).post('/api/alerts').send({});

    expect(res.status).toBe(401);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
  });
});

if (!hasBuild) {
  console.warn(
    `csp.test.js: no client build at ${clientDist}; skipping the built-client CSP checks. ` +
      'Run "npm run build" first (CI does).',
  );
}

describe.skipIf(!hasBuild)('the built client under the CSP', () => {
  const served = createApp({ serveClient: true, clientDist });
  const html = hasBuild ? readFileSync(join(clientDist, 'index.html'), 'utf8') : '';

  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)].map(([, attrs, body]) => ({
    src: /\bsrc="([^"]*)"/i.exec(attrs)?.[1],
    body,
  }));
  const linkHrefs = [...html.matchAll(/<link\b[^>]*\bhref="([^"]*)"/gi)].map(([, href]) => href);
  const isSameOrigin = (url) => url.startsWith('/') && !url.startsWith('//');

  it('serves index.html with the CSP header', async () => {
    const res = await request(served).get('/');

    expect(res.status).toBe(200);
    expect(cspOf(res)['default-src']).toEqual(["'self'"]);
  });

  it('has no inline scripts (script-src self would block them)', () => {
    expect(scripts.length).toBeGreaterThan(0);
    for (const script of scripts) {
      expect(script.src).toBeDefined();
      expect(script.body.trim()).toBe('');
    }
  });

  it('has no inline event handlers or inline styles', () => {
    expect(html).not.toMatch(/\son[a-z]+="/i);
    expect(html).not.toMatch(/<style\b/i);
  });

  it('loads every script and stylesheet from the same origin, and each one is served', async () => {
    const urls = [...scripts.map((s) => s.src), ...linkHrefs];

    for (const url of urls) {
      expect(isSameOrigin(url), `${url} is not same-origin`).toBe(true);
      const res = await request(served).get(url);
      expect(res.status, `GET ${url}`).toBe(200);
    }
  });

  it('references no other origin from the built CSS', () => {
    const cssFiles = linkHrefs.filter((href) => href.endsWith('.css'));

    for (const href of cssFiles) {
      const css = readFileSync(join(clientDist, href), 'utf8');
      expect(css, href).not.toMatch(/url\(\s*['"]?(https?:)?\/\//i);
      expect(css, href).not.toMatch(/@import\s+(url\()?\s*['"]?(https?:)?\/\//i);
    }
  });
});
