import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const MIN = 60 * 1000;

const deploy = {
  service: 'checkout-api',
  version: 'v1.4.2',
  commitSha: 'a1b2c3d',
  author: 'sam',
};

const post = (body) => request(app).post('/api/deploys').set(ingestAuth).send(body);

beforeEach(async () => {
  await Service.create([
    { name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' },
    { name: 'search', ownerTeam: 'Discovery', onCall: 'disc-oncall' },
  ]);
});

describe('POST /api/deploys', () => {
  it('creates a deploy, defaults deployedAt to now and returns 201', async () => {
    const before = Date.now();
    const res = await post(deploy);

    expect(res.status).toBe(201);
    expect(res.body.deploy).toMatchObject(deploy);
    const deployedAt = Date.parse(res.body.deploy.deployedAt);
    expect(deployedAt).toBeGreaterThanOrEqual(before - 1000);
    expect(deployedAt).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('keeps an explicit deployedAt and returns it in UTC', async () => {
    const res = await post({ ...deploy, deployedAt: '2026-12-20T10:00:00+05:30' });

    expect(res.status).toBe(201);
    expect(res.body.deploy.deployedAt).toBe('2026-12-20T04:30:00.000Z');
  });

  it('lowercases the commit SHA', async () => {
    const res = await post({ ...deploy, commitSha: 'ABCDEF1234' });

    expect(res.status).toBe(201);
    expect(res.body.deploy.commitSha).toBe('abcdef1234');
  });

  it.each([
    ['too short', 'abc123'],
    ['too long', 'a'.repeat(41)],
    ['not hex', 'xyz1234'],
  ])('rejects a bad commit SHA (%s) with 400', async (_label, commitSha) => {
    const res = await post({ ...deploy, commitSha });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fieldErrors).toHaveProperty('commitSha');
  });

  it('accepts a full 40-character SHA', async () => {
    const res = await post({ ...deploy, commitSha: 'f'.repeat(40) });

    expect(res.status).toBe(201);
  });

  it('answers 422 for an unknown service', async () => {
    const res = await post({ ...deploy, service: 'no-such-service' });

    expect(res.status).toBe(422);
    expect(res.body.error).toMatchObject({
      code: 'UNKNOWN_SERVICE',
      details: { fieldErrors: { service: [expect.any(String)] } },
    });
  });

  it('rejects deployedAt more than 5 minutes in the future with 400', async () => {
    const res = await post({ ...deploy, deployedAt: new Date(Date.now() + 10 * MIN).toISOString() });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('deployedAt');
  });

  it('accepts deployedAt slightly in the future (clock skew)', async () => {
    const res = await post({ ...deploy, deployedAt: new Date(Date.now() + 2 * MIN).toISOString() });

    expect(res.status).toBe(201);
  });

  it('rejects a deployedAt that is not ISO 8601 with 400', async () => {
    const res = await post({ ...deploy, deployedAt: 'yesterday' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('deployedAt');
  });
});

describe('GET /api/deploys', () => {
  beforeEach(async () => {
    const now = Date.now();
    await post({ ...deploy, version: 'old', deployedAt: new Date(now - 60 * MIN).toISOString() }).expect(201);
    await post({ ...deploy, version: 'new', deployedAt: new Date(now - 5 * MIN).toISOString() }).expect(201);
    await post({ ...deploy, service: 'search', version: 's1', deployedAt: new Date(now - 30 * MIN).toISOString() }).expect(201);
  });

  it('lists all deploys newest first', async () => {
    const res = await request(app).get('/api/deploys');

    expect(res.status).toBe(200);
    expect(res.body.deploys.map((d) => d.version)).toEqual(['new', 's1', 'old']);
  });

  it('filters by ?service', async () => {
    const res = await request(app).get('/api/deploys').query({ service: 'checkout-api' });

    expect(res.status).toBe(200);
    expect(res.body.deploys.map((d) => d.version)).toEqual(['new', 'old']);
  });

  it('rejects an invalid ?service with 400', async () => {
    const res = await request(app).get('/api/deploys').query({ service: 'Not Valid' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('service');
  });
});
