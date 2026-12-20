import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import app from '../src/app.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const MIN = 60 * 1000;

const alert = {
  service: 'checkout-api',
  alertname: 'HighErrorRate',
  title: 'Checkout 5xx above 5%',
  severity: 'critical',
  labels: { region: 'eu-west-1', env: 'prod' },
};

const post = (body) => request(app).post('/api/alerts').set(ingestAuth).send(body);

beforeEach(async () => {
  await Service.create({ name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' });
});

describe('POST /api/alerts: new incident', () => {
  it('opens a new incident with 201', async () => {
    const res = await post(alert);

    expect(res.status).toBe(201);
    expect(res.body.created).toBe(true);
    expect(res.body.incident).toMatchObject({
      service: 'checkout-api',
      alertname: 'HighErrorRate',
      title: 'Checkout 5xx above 5%',
      severity: 'critical',
      labels: { region: 'eu-west-1', env: 'prod' },
      status: 'open',
      isOpen: true,
      occurrences: 1,
      fingerprint: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    expect(res.body.incident.timeline).toEqual([
      { at: res.body.incident.firstSeenAt, type: 'alert', message: 'Alert fired: Checkout 5xx above 5%' },
    ]);
  });

  it('defaults title to alertname and labels to {}', async () => {
    const res = await post({ service: 'checkout-api', alertname: 'DiskFull', severity: 'warning' });

    expect(res.status).toBe(201);
    expect(res.body.incident).toMatchObject({ title: 'DiskFull', labels: {} });
  });

  it('uses startsAt as firstSeenAt and the receive time as lastSeenAt', async () => {
    const startsAt = new Date(Date.now() - 10 * MIN);
    const before = Date.now();
    const res = await post({ ...alert, startsAt: startsAt.toISOString() });

    expect(res.status).toBe(201);
    expect(res.body.incident.firstSeenAt).toBe(startsAt.toISOString());
    expect(Date.parse(res.body.incident.lastSeenAt)).toBeGreaterThanOrEqual(before - 1000);
  });
});

describe('POST /api/alerts: deduplication', () => {
  it('returns 200 for the same alert twice, with occurrences 2 and one incident', async () => {
    const first = await post(alert);
    const second = await post(alert);

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(false);
    expect(second.body.incident._id).toBe(first.body.incident._id);
    expect(second.body.incident.occurrences).toBe(2);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('does not grow the timeline on repeats', async () => {
    await post(alert);
    await post(alert);
    const third = await post(alert);

    expect(third.body.incident.occurrences).toBe(3);
    expect(third.body.incident.timeline).toHaveLength(1);
  });

  it('matches alertname case-insensitively', async () => {
    await post(alert).expect(201);
    const res = await post({ ...alert, alertname: 'higherrorrate' });

    expect(res.status).toBe(200);
    expect(await Incident.countDocuments()).toBe(1);
  });

  it('keeps the fields set when the incident opened (title, severity) on repeats', async () => {
    await post(alert).expect(201);
    const res = await post({ ...alert, title: 'Changed', severity: 'info' });

    expect(res.body.incident).toMatchObject({ title: 'Checkout 5xx above 5%', severity: 'critical' });
  });

  it('moves firstSeenAt earlier and lastSeenAt later, never the reverse', async () => {
    const t0 = new Date(Date.now() - 20 * MIN);
    const tEarlier = new Date(Date.now() - 30 * MIN);
    const tLater = new Date(Date.now() - 5 * MIN);

    const first = await post({ ...alert, startsAt: t0.toISOString() });
    const earlier = await post({ ...alert, startsAt: tEarlier.toISOString() });
    const later = await post({ ...alert, startsAt: tLater.toISOString() });

    expect(earlier.body.incident.firstSeenAt).toBe(tEarlier.toISOString());
    expect(later.body.incident.firstSeenAt).toBe(tEarlier.toISOString());
    expect(Date.parse(later.body.incident.lastSeenAt)).toBeGreaterThanOrEqual(
      Date.parse(first.body.incident.lastSeenAt),
    );
  });

  it('handles concurrent identical alerts: one 201, the rest 200, one incident', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => post(alert)));
    const statuses = responses.map((r) => r.status).sort();

    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 200, 201]);
    expect(await Incident.countDocuments()).toBe(1);
    expect((await Incident.findOne().lean()).occurrences).toBe(8);
  });

  it('opens a new incident when the previous one is resolved', async () => {
    const first = await post(alert);
    await Incident.updateOne(
      { _id: first.body.incident._id },
      { $set: { status: 'resolved', isOpen: false, resolvedAt: new Date() } },
    );

    const res = await post(alert);

    expect(res.status).toBe(201);
    expect(res.body.incident._id).not.toBe(first.body.incident._id);
    expect(res.body.incident.occurrences).toBe(1);
    const old = await Incident.findById(first.body.incident._id).lean();
    expect(old).toMatchObject({ status: 'resolved', isOpen: false, occurrences: 1 });
    expect(await Incident.countDocuments()).toBe(2);
  });
});

describe('POST /api/alerts: duplicate-key retry', () => {
  const duplicateKey = () => Object.assign(new Error('E11000 duplicate key'), { code: 11000 });
  // findOneAndUpdate(...).lean() rejecting is what losing the insert race looks like.
  const failOnce = () => ({ lean: () => Promise.reject(duplicateKey()) });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('retries once after 11000 and succeeds', async () => {
    const spy = vi.spyOn(Incident, 'findOneAndUpdate').mockImplementationOnce(failOnce);

    const res = await post(alert);

    expect(res.status).toBe(201);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('answers 409 when the retry also hits 11000', async () => {
    const spy = vi
      .spyOn(Incident, 'findOneAndUpdate')
      .mockImplementationOnce(failOnce)
      .mockImplementationOnce(failOnce);

    const res = await post(alert);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE');
    expect(spy).toHaveBeenCalledTimes(2);
  });
});

describe('POST /api/alerts: rejected input', () => {
  it('answers 400 with field errors for an invalid body', async () => {
    const res = await post({ service: 'checkout-api', severity: 'urgent' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details.fieldErrors).sort()).toEqual(['alertname', 'severity']);
  });

  it('answers 400 for label names that are not identifiers', async () => {
    const res = await post({ ...alert, labels: { 'a.b': 'x', $where: 'y' } });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty(['labels.a.b']);
  });

  it('answers 400 for startsAt more than 5 minutes in the future', async () => {
    const res = await post({ ...alert, startsAt: new Date(Date.now() + 10 * MIN).toISOString() });

    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors).toHaveProperty('startsAt');
  });

  it('answers 422 for an unknown service and stores nothing', async () => {
    const res = await post({ ...alert, service: 'no-such-service' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('UNKNOWN_SERVICE');
    expect(await Incident.countDocuments()).toBe(0);
  });
});
