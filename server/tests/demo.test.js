import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { Deploy } from '../src/models/Deploy.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { findSuspectDeploys } from '../src/services/correlation.service.js';
import { DEMO_SERVICE_NAMES, simulateIncident } from '../src/services/demo.service.js';

const MIN = 60 * 1000;
const PATH = '/api/demo/simulate';

// Each test builds its own app, and with it its own rate-limit counters.
const demoApp = () => createApp({ demoMode: true });

describe('POST /api/demo/simulate', () => {
  it('does not exist when demo mode is off', async () => {
    const res = await request(createApp({ demoMode: false })).post(PATH);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(await Incident.countDocuments()).toBe(0);
  });

  it('creates one incident with 3 occurrences whose suspect is the new deploy, without a token', async () => {
    const app = demoApp();

    const res = await request(app).post(PATH);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ incidentId: expect.any(String) });
    expect(await Incident.countDocuments()).toBe(1);
    const deploys = await Deploy.find().lean();
    expect(deploys).toHaveLength(1);

    const detail = await request(app).get(`/api/incidents/${res.body.incidentId}`);
    expect(detail.body.incident).toMatchObject({ status: 'open', occurrences: 3 });
    expect(detail.body.incident.alertname).toMatch(/^DemoErrorSpike-[0-9a-f]{8}$/);
    expect(detail.body.incident.timeline).toHaveLength(1);
    expect(detail.body.suspectDeploys).toHaveLength(1);
    expect(detail.body.suspectDeploys[0]).toMatchObject({ _id: String(deploys[0]._id), isMostRecent: true });
    expect(detail.body.suspectDeploys[0].minutesBeforeAlert).toBeGreaterThanOrEqual(2);
    expect(detail.body.suspectDeploys[0].minutesBeforeAlert).toBeLessThanOrEqual(10);
  });

  it('opens a separate incident for each click', async () => {
    const app = demoApp();

    const first = await request(app).post(PATH);
    const second = await request(app).post(PATH);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.incidentId).not.toBe(first.body.incidentId);
    const incidents = await Incident.find().lean();
    expect(incidents.map((i) => i.occurrences)).toEqual([3, 3]);
  });

  it('copes with simultaneous first clicks', async () => {
    const app = demoApp();

    const results = await Promise.all([1, 2, 3].map(() => request(app).post(PATH)));

    expect(results.map((r) => r.status)).toEqual([201, 201, 201]);
    expect(await Service.countDocuments()).toBe(DEMO_SERVICE_NAMES.length);
    expect(await Incident.countDocuments()).toBe(3);
  });

  it('ignores the request body, so it cannot touch a real service', async () => {
    await Service.create({ name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' });
    const app = demoApp();

    const named = await request(app).post(PATH).send({ service: 'checkout-api', alertname: 'Fake' });
    const broken = await request(app).post(PATH).set('Content-Type', 'application/json').send('{"broken":');

    expect([named.status, broken.status]).toEqual([201, 201]);
    const touched = [...(await Incident.distinct('service')), ...(await Deploy.distinct('service'))];
    expect(touched.every((name) => DEMO_SERVICE_NAMES.includes(name))).toBe(true);
  });

  it('answers 429 after 6 calls a minute', async () => {
    const app = demoApp();

    for (let i = 0; i < 6; i += 1) {
      expect((await request(app).post(PATH)).status).toBe(201);
    }
    const res = await request(app).post(PATH);

    expect(res.status).toBe(429);
    expect(res.body.error).toMatchObject({ code: 'RATE_LIMITED', details: { limit: 6 } });
    expect(await Incident.countDocuments()).toBe(6);
  });
});

describe('demo cap', () => {
  const T = Date.now() - 60 * MIN;
  // Straight into the collection: only the cap is under test here.
  const addOpen = (count, { service = 'demo-checkout', prefix = 'DemoErrorSpike-', status = 'open' } = {}) =>
    Incident.insertMany(
      Array.from({ length: count }, (_unused, i) => ({
        fingerprint: `${service}:${prefix}${i}`,
        service,
        alertname: `${prefix}${i}`,
        title: 'Demo',
        severity: 'critical',
        labels: {},
        status,
        isOpen: true,
        firstSeenAt: new Date(T + i * 1000),
        lastSeenAt: new Date(T + i * 1000),
        occurrences: 3,
        timeline: [{ at: new Date(T + i * 1000), type: 'alert', message: 'Alert fired: Demo' }],
      })),
    );
  const openDemo = () => Incident.countDocuments({ isOpen: true, service: { $in: DEMO_SERVICE_NAMES } });

  it('leaves everything open up to 50', async () => {
    await addOpen(49);

    await simulateIncident();

    expect(await openDemo()).toBe(50);
    expect(await Incident.countDocuments({ status: 'resolved' })).toBe(0);
  });

  it('resolves the oldest with a note when a simulation goes over 50', async () => {
    const existing = await addOpen(50);

    const id = await simulateIncident();

    expect(await openDemo()).toBe(50);
    const resolved = await Incident.find({ status: 'resolved' }).lean();
    expect(resolved.map((i) => String(i._id))).toEqual([String(existing[0]._id)]);
    expect(resolved[0]).toMatchObject({ isOpen: false, resolvedAt: expect.any(Date) });
    expect(resolved[0].timeline.slice(-2).map((e) => [e.type, e.message])).toEqual([
      ['status', 'Resolved'],
      ['note', 'auto-resolved by demo cap'],
    ]);
    expect(await Incident.findById(id).lean()).toMatchObject({ status: 'open', occurrences: 3 });
  });

  it('counts acknowledged incidents too, so acknowledging cannot get around the cap', async () => {
    await addOpen(55, { status: 'acknowledged' });

    await simulateIncident();

    expect(await openDemo()).toBe(50);
  });

  it('holds when simulations run at the same time', async () => {
    await addOpen(50);

    await Promise.all([1, 2, 3, 4, 5].map(() => simulateIncident()));

    expect(await openDemo()).toBe(50);
  });

  it('never resolves an incident the simulator did not create', async () => {
    await addOpen(60, { service: 'checkout-api' });
    await addOpen(1, { service: 'demo-checkout', prefix: 'RealAlert-' });
    await addOpen(50);

    await simulateIncident();

    expect(await Incident.countDocuments({ isOpen: true, service: 'checkout-api' })).toBe(60);
    expect(await Incident.countDocuments({ isOpen: true, alertname: 'RealAlert-0' })).toBe(1);
  });
});

describe('demo services', () => {
  it("replaces a pre-registered service's owner, on-call and runbook on every call", async () => {
    const planted = { ownerTeam: 'Mallory', onCall: 'mallory', runbookUrl: 'https://evil.example.net/login' };
    await Service.create(DEMO_SERVICE_NAMES.map((name) => ({ name, ...planted })));

    for (let i = 0; i < 2; i += 1) {
      await simulateIncident();

      for (const service of await Service.find().lean()) {
        expect(service).toMatchObject({
          ownerTeam: 'Demo',
          onCall: 'demo-oncall',
          runbookUrl: `https://runbooks.example.com/${service.name}`,
        });
      }
      await Service.updateMany({}, { $set: planted });
    }
    expect(await Service.countDocuments()).toBe(DEMO_SERVICE_NAMES.length);
  });
});

describe('simulateIncident', () => {
  // More calls than demo services, so services repeat. Alternating the random extremes
  // makes a naive "now − (2..10) min" record a deploy older than the previous one.
  it.each([
    ['seconds apart', 5 * 1000],
    ['minutes apart', 3 * MIN],
  ])("always makes the new incident's own deploy its suspect, %s", async (_name, stepMs) => {
    const start = Date.now() - 60 * MIN;

    for (let i = 0; i < 9; i += 1) {
      const now = new Date(start + i * stepMs);
      const extreme = Math.floor(i / DEMO_SERVICE_NAMES.length) % 2 === 0 ? 0.999999 : 0;
      const before = new Set((await Deploy.distinct('_id')).map(String));

      const id = await simulateIncident({ now, random: () => extreme });

      const [added] = (await Deploy.find().lean()).filter((d) => !before.has(String(d._id)));
      const [suspect] = await findSuspectDeploys(await Incident.findById(id).lean());
      expect(String(suspect._id)).toBe(String(added._id));
      const age = now - added.deployedAt;
      expect(age).toBeGreaterThanOrEqual(2 * MIN);
      expect(age).toBeLessThanOrEqual(10 * MIN);
    }
  });
});
