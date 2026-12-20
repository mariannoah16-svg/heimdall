import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import app from '../src/app.js';
import { Deploy } from '../src/models/Deploy.js';
import { Service } from '../src/models/Service.js';
import { ingestAuth } from './helpers.js';

const MIN = 60 * 1000;

// The first alert's startsAt is pinned so every deploy time below is exact.
const T = new Date(Date.now() - 2 * 60 * MIN);
const at = (offsetMs) => new Date(T.getTime() + offsetMs);

const addDeploy = (version, deployedAt, service = 'checkout-api') =>
  Deploy.create({ service, version, commitSha: 'abcdef1', author: 'sam', deployedAt });

async function openIncident() {
  const res = await request(app).post('/api/alerts').set(ingestAuth).send({
    service: 'checkout-api',
    alertname: 'HighErrorRate',
    severity: 'critical',
    startsAt: T.toISOString(),
  });
  expect(res.status).toBe(201);
  return res.body.incident;
}

const suspectsFor = async (incident) => {
  const res = await request(app).get(`/api/incidents/${incident._id}`);
  expect(res.status).toBe(200);
  return res.body.suspectDeploys;
};

beforeEach(async () => {
  await Service.create([
    { name: 'checkout-api', ownerTeam: 'Payments', onCall: 'pay-oncall' },
    { name: 'search', ownerTeam: 'Discovery', onCall: 'disc-oncall' },
  ]);
});

describe('suspect deploys ("What changed?")', () => {
  it('counts a same-service deploy 10 minutes before the first alert', async () => {
    await addDeploy('minus-10', at(-10 * MIN));

    const suspects = await suspectsFor(await openIncident());

    expect(suspects.map((d) => d.version)).toEqual(['minus-10']);
    expect(suspects[0]).toMatchObject({ minutesBeforeAlert: 10, isMostRecent: true });
  });

  it('ignores a deploy 45 minutes before', async () => {
    await addDeploy('minus-45', at(-45 * MIN));

    expect(await suspectsFor(await openIncident())).toEqual([]);
  });

  it('ignores a deploy 5 minutes after the first alert', async () => {
    await addDeploy('plus-5', at(5 * MIN));

    expect(await suspectsFor(await openIncident())).toEqual([]);
  });

  it('ignores a deploy to another service in the window', async () => {
    await addDeploy('other-service', at(-10 * MIN), 'search');

    expect(await suspectsFor(await openIncident())).toEqual([]);
  });

  it('includes a deploy at exactly −30:00.000 and excludes one at −30:00.001', async () => {
    await addDeploy('edge-in', at(-30 * MIN));
    await addDeploy('edge-out', at(-30 * MIN - 1));

    const suspects = await suspectsFor(await openIncident());

    expect(suspects.map((d) => d.version)).toEqual(['edge-in']);
    expect(suspects[0].minutesBeforeAlert).toBe(30);
  });

  it('includes a deploy at exactly the first alert time', async () => {
    await addDeploy('same-instant', at(0));

    const suspects = await suspectsFor(await openIncident());

    expect(suspects.map((d) => d.version)).toEqual(['same-instant']);
    expect(suspects[0].minutesBeforeAlert).toBe(0);
  });

  it('lists suspects newest first and marks only the newest as most recent', async () => {
    await addDeploy('minus-25', at(-25 * MIN));
    await addDeploy('minus-3', at(-3 * MIN));
    await addDeploy('minus-12', at(-12 * MIN));
    await addDeploy('minus-45', at(-45 * MIN));
    await addDeploy('plus-5', at(5 * MIN));
    await addDeploy('other-service', at(-1 * MIN), 'search');

    const suspects = await suspectsFor(await openIncident());

    expect(suspects.map((d) => [d.version, d.isMostRecent])).toEqual([
      ['minus-3', true],
      ['minus-12', false],
      ['minus-25', false],
    ]);
  });

  it('moves the window when firstSeenAt moves earlier', async () => {
    await addDeploy('minus-40', at(-40 * MIN));
    const incident = await openIncident();
    expect(await suspectsFor(incident)).toEqual([]);

    // A repeat with startsAt 15 minutes earlier moves firstSeenAt to T−15m, so the window becomes T−45m..T−15m.
    await request(app)
      .post('/api/alerts')
      .set(ingestAuth)
      .send({
        service: 'checkout-api',
        alertname: 'HighErrorRate',
        severity: 'critical',
        startsAt: at(-15 * MIN).toISOString(),
      })
      .expect(200);

    const suspects = await suspectsFor(incident);
    expect(suspects.map((d) => [d.version, d.minutesBeforeAlert])).toEqual([['minus-40', 25]]);
  });
});
