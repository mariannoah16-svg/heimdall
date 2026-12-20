import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const HIGH = 100_000;
const alert = { service: 'checkout-api', alertname: 'HighErrorRate', severity: 'critical' };
const service = (name) => ({ name, ownerTeam: 'Payments', onCall: 'pay-oncall' });

const appWith = ({ ingestPerMinute = HIGH, writePerMinute = HIGH, trustProxy = false } = {}) =>
  createApp({ rateLimits: { ingestPerMinute, writePerMinute }, trustProxy });

const postAlert = (app, ip) => {
  const req = request(app).post('/api/alerts').set(ingestAuth);
  if (ip) req.set('X-Forwarded-For', ip);
  return req.send(alert);
};

const expectRateLimited = (res) => {
  expect(res.status).toBe(429);
  expect(res.body.error.code).toBe('RATE_LIMITED');
  expect(res.headers['retry-after']).toBeDefined();
};

beforeEach(async () => {
  await Service.create(service('checkout-api'));
});

describe('ingest rate limit', () => {
  it('answers 429 RATE_LIMITED once the per-minute limit is used up', async () => {
    const app = appWith({ ingestPerMinute: 3 });

    for (let i = 0; i < 3; i += 1) {
      const res = await postAlert(app);
      expect(res.status).toBeLessThan(300);
      expect(res.headers.ratelimit).toMatch(/r=\d+/);
    }

    const res = await postAlert(app);
    expectRateLimited(res);
    expect(res.body.error.details).toEqual({ limit: 3, windowSeconds: 60 });
  });

  it('counts requests with a bad token too, so guessing is limited', async () => {
    const app = appWith({ ingestPerMinute: 2 });
    const guess = () => request(app).post('/api/deploys').set('Authorization', 'Bearer nope').send({});

    expect((await guess()).status).toBe(401);
    expect((await guess()).status).toBe(401);
    expectRateLimited(await guess());
  });
});

describe('UI write rate limit', () => {
  it('limits POST /api/services and PATCH /api/incidents/:id/status together', async () => {
    const app = appWith({ writePerMinute: 2 });
    const { body } = await postAlert(app);

    expect((await request(app).post('/api/services').send(service('search'))).status).toBe(201);
    expect((await request(app).post('/api/services').send(service('payments'))).status).toBe(201);

    expectRateLimited(
      await request(app).patch(`/api/incidents/${body.incident._id}/status`).send({ status: 'acknowledged' }),
    );
  });

  it('does not limit reads', async () => {
    const app = appWith({ writePerMinute: 1, ingestPerMinute: 1 });

    for (let i = 0; i < 5; i += 1) {
      expect((await request(app).get('/api/services')).status).toBe(200);
      expect((await request(app).get('/api/incidents')).status).toBe(200);
    }
  });

  it('keeps the ingest and write limits separate', async () => {
    const app = appWith({ writePerMinute: 1, ingestPerMinute: HIGH });

    expect((await request(app).post('/api/services').send(service('search'))).status).toBe(201);
    expect((await postAlert(app)).status).toBe(201);
    expect((await postAlert(app)).status).toBe(200);
  });
});

describe('client IP keying', () => {
  it('trusts one proxy hop by default only in production', () => {
    // Tests run with NODE_ENV=test.
    expect(createApp().get('trust proxy')).toBe(false);
    expect(appWith({ trustProxy: 1 }).get('trust proxy')).toBe(1);
  });

  it('with trust proxy 1, keys the limit on the client IP from X-Forwarded-For', async () => {
    const app = appWith({ ingestPerMinute: 1, trustProxy: 1 });

    expect((await postAlert(app, '203.0.113.10')).status).toBe(201);
    expectRateLimited(await postAlert(app, '203.0.113.10'));

    // A different client behind the same proxy has its own allowance.
    expect((await postAlert(app, '203.0.113.20')).status).toBe(200);
  });

  it('with trust proxy 1, uses the address the proxy saw, not one the client prepended', async () => {
    const app = appWith({ ingestPerMinute: 1, trustProxy: 1 });

    expect((await postAlert(app, '198.51.100.1, 203.0.113.10')).status).toBe(201);
    // Same real client (last hop), different forged first entry: still limited.
    expectRateLimited(await postAlert(app, '198.51.100.2, 203.0.113.10'));
  });

  it('without trust proxy, ignores X-Forwarded-For so a client cannot pick its own key', async () => {
    const app = appWith({ ingestPerMinute: 1, trustProxy: false });

    expect((await postAlert(app, '203.0.113.10')).status).toBe(201);
    expectRateLimited(await postAlert(app, '203.0.113.20'));
  });
});
