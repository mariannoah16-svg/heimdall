import { randomBytes } from 'node:crypto';
import { Deploy } from '../models/Deploy.js';
import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';
import { ingestAlert, transitionStatus } from './incident.service.js';

const MINUTE_MS = 60 * 1000;
const DUPLICATE_KEY = 11000;
const ALERTS_PER_INCIDENT = 3;
const ALERTNAME_PREFIX = 'DemoErrorSpike-';
const MAX_OPEN_INCIDENTS = 50;

/** The only services the simulator ever touches. */
const DEMO_SERVICES = [
  { name: 'demo-checkout', ownerTeam: 'Demo', onCall: 'demo-oncall', title: 'Demo: checkout error spike', severity: 'critical' },
  { name: 'demo-payments', ownerTeam: 'Demo', onCall: 'demo-oncall', title: 'Demo: payment failures rising', severity: 'critical' },
  { name: 'demo-search', ownerTeam: 'Demo', onCall: 'demo-oncall', title: 'Demo: search latency above 2s', severity: 'warning' },
];

export const DEMO_SERVICE_NAMES = DEMO_SERVICES.map((service) => service.name);

/**
 * Creates the demo services, or resets their details. Anyone can register a service, so
 * someone could claim a demo name first with a runbook link of their own; $set on every
 * call (not $setOnInsert) replaces it.
 */
async function ensureDemoServices() {
  await Promise.all(
    DEMO_SERVICES.map(async ({ name, ownerTeam, onCall }) => {
      const details = { $set: { ownerTeam, onCall, runbookUrl: `https://runbooks.example.com/${name}` } };
      try {
        await Service.updateOne({ name }, details, { upsert: true });
      } catch (err) {
        if (err?.code !== DUPLICATE_KEY) throw err;
        // Someone else inserted it first, so it exists now.
        await Service.updateOne({ name }, details);
      }
    }),
  );
}

/**
 * Resolves the oldest simulated incidents beyond MAX_OPEN_INCIDENTS. Runs after each
 * new one, so simultaneous simulations still end at the cap. Acknowledged ones count
 * too. Matches the simulator's own alertnames, so a real alert sent to a demo service
 * is never touched.
 */
async function enforceCap() {
  const excess = await Incident.find(
    {
      status: { $in: ['open', 'acknowledged'] },
      service: { $in: DEMO_SERVICE_NAMES },
      alertname: { $regex: `^${ALERTNAME_PREFIX}` },
    },
    { _id: 1 },
  )
    .sort({ firstSeenAt: -1, _id: -1 })
    .skip(MAX_OPEN_INCIDENTS)
    .lean();

  for (const { _id } of excess) {
    try {
      await transitionStatus(_id, { status: 'resolved', note: 'auto-resolved by demo cap' });
    } catch (err) {
      // Already resolved by a person or a simultaneous simulation.
      if (err?.code !== 'INVALID_TRANSITION') throw err;
    }
  }
}

/** The demo service whose latest deploy is oldest (or that has none), with that deploy's time. */
async function leastRecentlyDeployed() {
  const latest = await Promise.all(
    DEMO_SERVICES.map(async (service) => {
      const deploy = await Deploy.findOne({ service: service.name }, { deployedAt: 1 }).sort({ deployedAt: -1 }).lean();
      return { service, lastDeployAt: deploy?.deployedAt.getTime() ?? 0 };
    }),
  );
  return latest.reduce((oldest, candidate) => (candidate.lastDeployAt < oldest.lastDeployAt ? candidate : oldest));
}

/**
 * Creates one synthetic incident the way a real one would arrive: a deploy a few
 * minutes ago, then the same alert three times (deduplicated by ingestAlert into one
 * incident with 3 occurrences). Takes no request input.
 *
 * The deploy is 2–10 minutes old but always newer than the service's previous one;
 * otherwise an earlier simulation's deploy could be the newest in the window and be
 * shown as the suspect instead. There is room, because every earlier simulated deploy
 * was already at least 2 minutes old when it was recorded.
 *
 * The alertname is unique per call, so each call opens a new incident. At most
 * MAX_OPEN_INCIDENTS stay open; the oldest are resolved.
 *
 * @returns {Promise<string>} the new incident's id
 */
export async function simulateIncident({ now = new Date(), random = Math.random } = {}) {
  await ensureDemoServices();
  const { service, lastDeployAt } = await leastRecentlyDeployed();

  const newest = now.getTime() - 2 * MINUTE_MS;
  const oldest = Math.min(Math.max(now.getTime() - 10 * MINUTE_MS, lastDeployAt + 1), newest);

  await Deploy.create({
    service: service.name,
    version: `v2.${Math.floor(random() * 20)}.${Math.floor(random() * 10)}`,
    commitSha: randomBytes(20).toString('hex'),
    author: 'demo-bot',
    deployedAt: new Date(oldest + Math.floor(random() * (newest - oldest + 1))),
  });

  const alert = {
    service: service.name,
    alertname: `${ALERTNAME_PREFIX}${randomBytes(4).toString('hex')}`,
    title: service.title,
    severity: service.severity,
    labels: { env: 'demo' },
    startsAt: now,
  };
  let incident;
  for (let i = 0; i < ALERTS_PER_INCIDENT; i += 1) {
    ({ incident } = await ingestAlert(alert, { now }));
  }
  await enforceCap();
  return String(incident._id);
}
