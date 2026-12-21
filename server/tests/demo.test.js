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
