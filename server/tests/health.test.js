import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import app, { createApp } from '../src/app.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { validate } from '../src/middleware/validate.js';

describe('GET /api/health', () => {
  it('returns 200 with the database up', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', db: 'up', ingestAuth: true });
  });

  it('reports ingestAuth false when no ingest token is configured', async () => {
    const res = await request(createApp({ ingestToken: null })).get('/api/health');

    expect(res.body.ingestAuth).toBe(false);
  });

  it.each([true, false])('reports demoMode %s', async (demoMode) => {
    const res = await request(createApp({ demoMode })).get('/api/health');

    expect(res.body.demoMode).toBe(demoMode);
  });
});

describe('error shape', () => {
  it('answers unknown /api routes with a JSON 404', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: expect.any(String), details: null },
    });
  });

  it('answers malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/services')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });
});

describe('validate middleware', () => {
  const testApp = express();
  testApp.use(express.json());
  testApp.get(
    '/q',
    validate({ query: z.object({ limit: z.coerce.number().int().max(100) }) }),
    (req, res) => res.json({ validated: req.validated.query, raw: req.query }),
  );
  testApp.post(
    '/b',
    validate({ body: z.object({ name: z.string().min(1), nested: z.object({ n: z.number() }) }) }),
    (req, res) => res.json(req.validated.body),
  );
  testApp.use(errorHandler);

  it('stores parsed query in req.validated and leaves req.query untouched', async () => {
    const res = await request(testApp).get('/q?limit=5');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ validated: { limit: 5 }, raw: { limit: '5' } });
  });

  it('turns a ZodError into 400 with field errors keyed by path', async () => {
    const res = await request(testApp).post('/b').send({ name: '', nested: { n: 'x' } });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fieldErrors).sort()).toEqual(['name', 'nested.n']);
  });
});
