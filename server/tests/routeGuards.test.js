import http from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Deploy } from '../src/models/Deploy.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { ingestAlert } from '../src/services/incident.service.js';

const HIGH = 100_000;

/** Every write route, with a body that would succeed if its guard were skipped. */
const ROUTES = {
  alerts: {
    method: 'POST',
    path: '/api/alerts',
    body: { service: 'checkout-api', alertname: 'Forged', severity: 'critical' },
  },
  deploys: {
    method: 'POST',
    path: '/api/deploys',
    body: { service: 'checkout-api', version: 'v6.6.6', commitSha: 'a1b2c3d', author: 'mallory' },
  },
  services: { method: 'POST', path: '/api/services', body: { name: 'forged', ownerTeam: 'x', onCall: 'x' } },
  status: { method: 'PATCH', path: '/api/incidents/:id/status', body: { status: 'resolved' } },
  demo: { method: 'POST', path: '/api/demo/simulate' },
};
const TOKEN_ROUTES = ['alerts', 'deploys'];

/** Variants Express matches to the route: these must be answered by the guard. */
const MATCHING = {
  'as documented': (p) => p,
  'trailing /': (p) => `${p}/`,
  'upper-case': (p) => p.replace(/[a-z]+/g, (word) => (word === 'api' ? word : word.toUpperCase())),
  'upper-case /API': (p) => p.replace('/api/', '/API/'),
  'with a query': (p) => `${p}/?x=1`,
};

/**
 * Variants Express may or may not match. It doesn't resolve "/./", "/../" or encoded
 * letters, so most get a 404, which is as safe as a 401 or 429: no handler ran.
 */
const UNUSUAL = {
  'trailing //': (p) => `${p}//`,
  'trailing ///': (p) => `${p}///`,
  'upper-case with //': (p) => `${p.replace('/api/', '/API/')}//`,
  '// with a query': (p) => `${p}//?x=1`,
  'leading //': (p) => `/${p}`,
  '// after /api': (p) => p.replace('/api/', '/api//'),
  '/./ after /api': (p) => p.replace('/api/', '/api/./'),
  'trailing /./': (p) => `${p}/./`,
  'trailing /.': (p) => `${p}/.`,
  '/x/../': (p) => p.replace('/api/', '/api/x/../'),
  'encoded letter': (p) => p.replace(/\/api\/(.)/, (_all, c) => `/api/%${c.charCodeAt(0).toString(16)}`),
  'encoded trailing slash': (p) => `${p}%2F`,
};

/** Sends the path exactly as given; fetch and supertest may normalise "/./" and "/../" first. */
function send(port, { method, body }, path) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path, headers: { 'Content-Type': 'application/json' } },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', reject);
    req.end(body && JSON.stringify(body));
  });
}

let server;
const listen = (rateLimits) =>
  new Promise((resolve) => {
    server = createApp({ demoMode: true, rateLimits }).listen(0, '127.0.0.1', () => resolve(server.address().port));
  });

let incidentId;

beforeEach(async () => {
  await Service.create({ name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' });
  const { incident } = await ingestAlert({ service: 'checkout-api', alertname: 'Real', severity: 'critical' });
  incidentId = String(incident._id);
});

afterEach(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

/** Sends every variant of a route and returns the answers that aren't allowed. */
async function wrongAnswers(port, route, guardStatus) {
  const wrong = [];
  const check = async (variants, allowed) => {
    for (const [name, vary] of Object.entries(variants)) {
      const path = vary(route.path).replace(/:id/i, incidentId);
      const status = await send(port, route, path);
      if (!allowed.includes(status)) wrong.push(`${name}: ${route.method} ${path} → ${status}`);
    }
  };
  await check(MATCHING, [guardStatus]);
  await check(UNUSUAL, [guardStatus, 404]);
  return wrong;
}

async function expectNothingWritten() {
  expect(await Service.countDocuments()).toBe(1);
  expect(await Deploy.countDocuments()).toBe(0);
  const incidents = await Incident.find().lean();
  expect(incidents.map((i) => [i.alertname, i.status, i.occurrences])).toEqual([['Real', 'open', 1]]);
}

describe('path variants', () => {
  it.each(TOKEN_ROUTES)('%s: none gets in without a token', async (name) => {
    const port = await listen({ ingestPerMinute: HIGH, writePerMinute: HIGH });

    expect(await wrongAnswers(port, ROUTES[name], 401)).toEqual([]);
    await expectNothingWritten();
  });

  it.each(TOKEN_ROUTES)('%s: the "//" that used to skip the token check gets 401', async (name) => {
    const port = await listen({ ingestPerMinute: HIGH, writePerMinute: HIGH });

    expect(await send(port, ROUTES[name], `${ROUTES[name].path}//`)).toBe(401);
  });

  it.each(Object.keys(ROUTES))('%s: none escapes a used-up rate limit', async (name) => {
    // A limit of 0 blocks every request, so anything but 429 or 404 is a bypass.
    const port = await listen({ ingestPerMinute: 0, writePerMinute: 0, demoPerMinute: 0 });

    expect(await wrongAnswers(port, ROUTES[name], 429)).toEqual([]);
    await expectNothingWritten();
  });
});

it('every write route starts with a rate limiter, so a new one cannot be forgotten', () => {
  const writes = [];
  const walk = (stack) => {
    for (const { route, handle } of stack) {
      if (route && !route.methods.get) writes.push({ path: route.path, first: route.stack[0].handle });
      else if (handle?.stack) walk(handle.stack);
    }
  };
  walk(createApp({ demoMode: true }).router.stack);

  expect(writes).toHaveLength(Object.keys(ROUTES).length);
  // resetKey exists only on express-rate-limit middleware.
  for (const { path, first } of writes) expect(first.resetKey, path).toBeTypeOf('function');
});
