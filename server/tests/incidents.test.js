import mongoose from 'mongoose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { Deploy } from '../src/models/Deploy.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const MISSING_ID = '0123456789abcdef01234567';

const fire = async (overrides = {}) => {
  const res = await request(app)
    .post('/api/alerts')
    .set(ingestAuth)
    .send({ service: 'checkout-api', alertname: 'HighErrorRate', severity: 'critical', ...overrides });
  expect([200, 201]).toContain(res.status);
  return res.body.incident;
};

const patchStatus = (id, body) => request(app).patch(`/api/incidents/${id}/status`).send(body);

beforeEach(async () => {
  await Service.create([
    { name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall', runbookUrl: 'https://rb.example.com/checkout' },
    { name: 'search', ownerTeam: 'Discovery', onCall: 'disc-oncall' },
  ]);
});

describe('GET /api/incidents', () => {
  let open;
  let acked;
  let resolved;

  beforeEach(async () => {
    open = await fire({ alertname: 'A' });
    acked = await fire({ alertname: 'B' });
    resolved = await fire({ service: 'search', alertname: 'C' });
    await patchStatus(acked._id, { status: 'acknowledged' }).expect(200);
    await patchStatus(resolved._id, { status: 'resolved' }).expect(200);
  });

  const ids = (res) => res.body.incidents.map((i) => i._id).sort();

  it('lists all incidents without timelines when no status is given', async () => {
    const res = await request(app).get('/api/incidents');

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([open._id, acked._id, resolved._id].sort());
    expect(res.body.incidents[0]).not.toHaveProperty('timeline');
  });

  it('filters by a comma-separated status list (open,acknowledged excludes resolved)', async () => {
    const res = await request(app).get('/api/incidents').query({ status: 'open,acknowledged' });

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([open._id, acked._id].sort());
  });

  it('filters by a single status', async () => {
    const res = await request(app).get('/api/incidents').query({ status: 'resolved' });

    expect(ids(res)).toEqual([resolved._id]);
  });

  it('filters by service', async () => {
    const res = await request(app).get('/api/incidents').query({ service: 'search' });

    expect(ids(res)).toEqual([resolved._id]);
  });

  it('answers 400 for an unknown status in the list', async () => {
    const res = await request(app).get('/api/incidents').query({ status: 'open,closed' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/incidents: suspect deploys and summary', () => {
  const MIN = 60 * 1000;
  const T = new Date(Date.now() - 60 * MIN);

  const addDeploy = (version, offsetMs, service = 'checkout-api') =>
    Deploy.create({
      service,
      version,
      commitSha: 'abcdef1',
      author: 'sam',
      deployedAt: new Date(T.getTime() + offsetMs),
    });
  const fireAt = (overrides = {}) => fire({ startsAt: T.toISOString(), ...overrides });
  const list = async (query = {}) => {
    const res = await request(app).get('/api/incidents').query(query);
    expect(res.status).toBe(200);
    return res.body;
  };

  /** Runs fn and returns the methods it called on the deploys collection, of any kind. */
  async function deployQueries(fn) {
    const calls = [];
    mongoose.set('debug', (collection, method) => {
      if (collection === Deploy.collection.name) calls.push(method);
    });
    try {
      await fn();
    } finally {
      mongoose.set('debug', false);
    }
    return calls;
  }

  it('gives each row the newest deploy in its own window', async () => {
    await addDeploy('v1', -12 * MIN);
    await addDeploy('v2', -3 * MIN);
    await addDeploy('after-alert', 1);
    await addDeploy('other-service', -1 * MIN, 'search');
    await fireAt();

    const { incidents } = await list();

    expect(incidents[0].suspectDeploy).toEqual({ version: 'v2', commitSha: 'abcdef1', minutesBeforeAlert: 3 });
  });

  it('matches incidents on different services and at different times independently', async () => {
    await addDeploy('checkout-old', -65 * MIN);
    await addDeploy('checkout-new', -5 * MIN);
    await addDeploy('search-new', -7 * MIN, 'search');
    await fireAt({ alertname: 'Now' });
    await fireAt({ alertname: 'Earlier', startsAt: new Date(T.getTime() - 60 * MIN).toISOString() });
    await fireAt({ alertname: 'Search', service: 'search' });

    const { incidents } = await list();

    const versions = Object.fromEntries(incidents.map((i) => [i.alertname, i.suspectDeploy?.version]));
    expect(versions).toEqual({ Now: 'checkout-new', Earlier: 'checkout-old', Search: 'search-new' });
  });

  it.each([
    ['exactly 30 min before', -30 * MIN, 30],
    ['at the first alert', 0, 0],
  ])('includes a deploy %s', async (_name, offset, minutesBeforeAlert) => {
    await addDeploy('edge', offset);
    await fireAt();

    expect((await list()).incidents[0].suspectDeploy).toMatchObject({ version: 'edge', minutesBeforeAlert });
  });

  it('gives null when no deploy is in the window, even if another incident widens the query', async () => {
    await addDeploy('too-old', -30 * MIN - 1);
    await fireAt({ alertname: 'Now' });
    await fireAt({ alertname: 'Earlier', service: 'search', startsAt: new Date(T.getTime() - 60 * MIN).toISOString() });

    const { incidents } = await list();

    expect(incidents.map((i) => i.suspectDeploy)).toEqual([null, null]);
  });

  describe('with a mix of incidents', () => {
    beforeEach(async () => {
      await addDeploy('v2', -3 * MIN);
      await fireAt({ alertname: 'Critical' });
      await fireAt({ alertname: 'Warning', severity: 'warning', service: 'search' });
      const acked = await fireAt({ alertname: 'Acked', service: 'search' });
      const resolved = await fireAt({ alertname: 'Resolved' });
      await patchStatus(acked._id, { status: 'acknowledged' }).expect(200);
      await patchStatus(resolved._id, { status: 'resolved' }).expect(200);
    });

    // 1 of the 3 active incidents has a suspect; the resolved one (which has one too) is not counted.
    const summary = { openCritical: 1, openWarning: 1, acknowledged: 1, openWithSuspectPct: 33 };

    it.each([
      ['no filter', {}, 4],
      ['resolved only', { status: 'resolved' }, 1],
      ['one service', { service: 'search' }, 2],
      ['a filter with no rows', { status: 'resolved', service: 'search' }, 0],
    ])('returns the same summary with %s', async (_name, query, rows) => {
      const body = await list(query);

      expect(body.incidents).toHaveLength(rows);
      expect(body.summary).toEqual(summary);
    });

    it('still finds the suspect for resolved rows', async () => {
      const { incidents } = await list({ status: 'resolved' });

      expect(incidents[0].suspectDeploy).toMatchObject({ version: 'v2', minutesBeforeAlert: 3 });
    });

    it.each([
      ['unfiltered', {}],
      ['filtered to resolved', { status: 'resolved' }],
    ])('makes exactly one Deploy query for rows and summary, %s', async (_name, query) => {
      expect(await deployQueries(() => list(query))).toEqual(['find']);
    });
  });

  it('returns a zero summary, not NaN or null, on an empty board', async () => {
    expect(await list()).toEqual({
      incidents: [],
      summary: { openCritical: 0, openWarning: 0, acknowledged: 0, openWithSuspectPct: 0 },
    });
  });
});

describe('GET /api/incidents/:id', () => {
  it('returns the incident with its service and suspect deploys', async () => {
    const incident = await fire();

    const res = await request(app).get(`/api/incidents/${incident._id}`);

    expect(res.status).toBe(200);
    expect(res.body.incident).toMatchObject({ _id: incident._id, timeline: expect.any(Array) });
    expect(res.body.service).toMatchObject({ name: 'checkout-api', ownerTeam: 'Payments' });
    expect(res.body.suspectDeploys).toEqual(expect.any(Array));
  });

  it('answers 400 for a malformed id', async () => {
    const res = await request(app).get('/api/incidents/not-an-id');

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('id');
  });

  it('answers 404 for an id that does not exist', async () => {
    const res = await request(app).get(`/api/incidents/${MISSING_ID}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('PATCH /api/incidents/:id/status', () => {
  it('moves open → acknowledged → resolved and records each step', async () => {
    const incident = await fire();

    const acked = await patchStatus(incident._id, { status: 'acknowledged' });
    expect(acked.status).toBe(200);
    expect(acked.body.incident).toMatchObject({ status: 'acknowledged', isOpen: true });
    expect(acked.body.incident).not.toHaveProperty('resolvedAt');

    const resolved = await patchStatus(incident._id, { status: 'resolved' });
    expect(resolved.status).toBe(200);
    expect(resolved.body.incident).toMatchObject({
      status: 'resolved',
      isOpen: false,
      resolvedAt: expect.any(String),
    });
    expect(resolved.body.incident.timeline.map((e) => [e.type, e.message])).toEqual([
      ['alert', 'Alert fired: HighErrorRate'],
      ['status', 'Acknowledged'],
      ['status', 'Resolved'],
    ]);
  });

  it('allows open → resolved directly', async () => {
    const incident = await fire();

    const res = await patchStatus(incident._id, { status: 'resolved' });

    expect(res.status).toBe(200);
    expect(res.body.incident.isOpen).toBe(false);
  });

  it('appends a note after the status entry', async () => {
    const incident = await fire();

    const res = await patchStatus(incident._id, { status: 'acknowledged', note: '  Rolling back v1.42  ' });

    expect(res.body.incident.timeline.slice(-2).map((e) => [e.type, e.message])).toEqual([
      ['status', 'Acknowledged'],
      ['note', 'Rolling back v1.42'],
    ]);
  });

  it.each([
    ['resolved', 'acknowledged'],
    ['resolved', 'resolved'],
    ['resolved', 'open'],
    ['acknowledged', 'acknowledged'],
    ['acknowledged', 'open'],
    ['open', 'open'],
  ])('answers 409 for %s → %s', async (from, to) => {
    const incident = await fire();
    if (from !== 'open') await patchStatus(incident._id, { status: from }).expect(200);

    const res = await patchStatus(incident._id, { status: to });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'INVALID_TRANSITION',
      details: { currentStatus: from, requestedStatus: to },
    });
  });

  it('lets only one of two concurrent acknowledges succeed', async () => {
    const incident = await fire();

    const results = await Promise.all([
      patchStatus(incident._id, { status: 'acknowledged' }),
      patchStatus(incident._id, { status: 'acknowledged' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const stored = await Incident.findById(incident._id).lean();
    expect(stored.timeline.filter((e) => e.type === 'status')).toHaveLength(1);
  });

  it('answers 400 for an unknown status value', async () => {
    const incident = await fire();

    const res = await patchStatus(incident._id, { status: 'closed' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('status');
  });

  it('answers 400 for a malformed id and 404 for a missing one', async () => {
    expect((await patchStatus('nope', { status: 'resolved' })).status).toBe(400);
    expect((await patchStatus(MISSING_ID, { status: 'resolved' })).status).toBe(404);
  });

  it('opens a new incident when the same alert fires after resolve', async () => {
    const first = await fire();
    await patchStatus(first._id, { status: 'resolved' }).expect(200);

    const res = await request(app)
      .post('/api/alerts')
      .set(ingestAuth)
      .send({ service: 'checkout-api', alertname: 'HighErrorRate', severity: 'critical' });

    expect(res.status).toBe(201);
    expect(res.body.incident._id).not.toBe(first._id);
    const old = await Incident.findById(first._id).lean();
    expect(old).toMatchObject({ status: 'resolved', isOpen: false, occurrences: 1 });
  });
});
