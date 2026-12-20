import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app, { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const bodies = {
  '/api/alerts': { service: 'checkout-api', alertname: 'HighErrorRate', severity: 'critical' },
  '/api/deploys': { service: 'checkout-api', version: 'v1.0.0', commitSha: 'a1b2c3d', author: 'sam' },
};

beforeEach(async () => {
  await Service.create({ name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' });
});

describe.each(Object.keys(bodies))('POST %s ingest token', (path) => {
  const body = bodies[path];

  const expectUnauthorized = (res) => {
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toBe('Bearer');
    expect(res.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: expect.any(String), details: null },
    });
  };

  it('rejects a request with no Authorization header', async () => {
    expectUnauthorized(await request(app).post(path).send(body));
  });

  it('rejects a wrong token', async () => {
    const res = await request(app)
      .post(path)
      .set('Authorization', `Bearer ${'x'.repeat(env.INGEST_TOKEN.length)}`)
      .send(body);

    expectUnauthorized(res);
    expect(res.body.error.message).toBe('Invalid ingest token');
  });

  it('rejects a token of a different length', async () => {
    expectUnauthorized(await request(app).post(path).set('Authorization', 'Bearer abc').send(body));
  });

  it('rejects the right token under a different scheme', async () => {
    const res = await request(app)
      .post(path)
      .set('Authorization', `Basic ${env.INGEST_TOKEN}`)
      .send(body);

    expectUnauthorized(res);
  });

  it('checks the token before parsing the body', async () => {
    const res = await request(app)
      .post(path)
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expectUnauthorized(res);
  });

  it('accepts the right token', async () => {
    const res = await request(app).post(path).set(ingestAuth).send(body);

    expect(res.status).toBe(201);
  });

  it('accepts a lower-case bearer scheme', async () => {
    const res = await request(app)
      .post(path)
      .set('Authorization', `bearer ${env.INGEST_TOKEN}`)
      .send(body);

    expect(res.status).toBe(201);
  });

  it('is open when no token is configured (development and test only)', async () => {
    const res = await request(createApp({ ingestToken: null })).post(path).send(body);

    expect(res.status).toBe(201);
  });
});

describe('routes outside ingest', () => {
  it('do not require the token (UI writes stay open)', async () => {
    const res = await request(app)
      .post('/api/services')
      .send({ name: 'search', ownerTeam: 'Discovery', onCall: 'disc-oncall' });

    expect(res.status).toBe(201);
  });

  it('do not require the token for reads', async () => {
    expect((await request(app).get('/api/deploys')).status).toBe(200);
  });
});
