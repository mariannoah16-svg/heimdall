import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../src/app.js';

const checkout = {
  name: 'checkout-api',
  ownerTeam: 'Payments',
  onCall: 'payments-oncall@example.com',
  runbookUrl: 'https://runbooks.example.com/checkout-api',
};

const post = (body) => request(app).post('/api/services').send(body);

describe('POST /api/services', () => {
  it('creates a service and returns 201', async () => {
    const res = await post(checkout);

    expect(res.status).toBe(201);
    expect(res.body.service).toMatchObject(checkout);
    expect(res.body.service._id).toEqual(expect.any(String));
    expect(res.body.service.createdAt).toEqual(expect.any(String));
    expect(res.body.service).not.toHaveProperty('__v');
  });

  it('accepts a missing or empty runbook URL', async () => {
    const res = await post({ name: 'search', ownerTeam: 'Discovery', onCall: 'disc', runbookUrl: '' });

    expect(res.status).toBe(201);
    expect(res.body.service).not.toHaveProperty('runbookUrl');
  });

  it('answers 409 for a duplicate name', async () => {
    await post(checkout).expect(201);
    const res = await post({ ...checkout, ownerTeam: 'Someone else' });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'DUPLICATE',
      details: { keyValue: { name: 'checkout-api' } },
    });
  });

  it.each([
    ['uppercase', 'Checkout-API'],
    ['underscore', 'checkout_api'],
    ['double hyphen', 'checkout--api'],
    ['leading hyphen', '-checkout'],
  ])('rejects a non-kebab name (%s) with 400', async (_label, name) => {
    const res = await post({ ...checkout, name });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fieldErrors).toHaveProperty('name');
  });

  it.each(['ftp://runbooks.example.com/x', 'javascript:alert(1)', 'not a url'])(
    'rejects runbook URL %s with 400',
    async (runbookUrl) => {
      const res = await post({ ...checkout, runbookUrl });

      expect(res.status).toBe(400);
      expect(res.body.error.details.fieldErrors).toHaveProperty('runbookUrl');
    },
  );

  it('reports every missing required field', async () => {
    const res = await post({});

    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fieldErrors).sort()).toEqual(['name', 'onCall', 'ownerTeam']);
  });
});

describe('GET /api/services', () => {
  it('lists services newest first', async () => {
    await post({ ...checkout, name: 'first' }).expect(201);
    await post({ ...checkout, name: 'second' }).expect(201);

    const res = await request(app).get('/api/services');

    expect(res.status).toBe(200);
    expect(res.body.services.map((s) => s.name)).toEqual(['second', 'first']);
  });

  it('returns an empty list when there are none', async () => {
    const res = await request(app).get('/api/services');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ services: [] });
  });
});
