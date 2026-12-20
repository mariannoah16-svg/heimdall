import { Deploy } from '../src/models/Deploy.js';
import { Incident } from '../src/models/Incident.js';
import { Service } from '../src/models/Service.js';
import { ingestAlert, transitionStatus } from '../src/services/incident.service.js';

const MIN = 60 * 1000;

/**
 * Replaces all services, deploys and incidents with sample data. Every time is
 * relative to `now`, so the data always looks recent.
 *
 * Alerts go through ingestAlert and status changes through transitionStatus, the
 * same paths the API uses, so the seeded data has the shape real data would.
 *
 * Seeded incidents:
 * - checkout-api HighErrorRate, open, 3 occurrences. Suspects: the deploys at −3m
 *   (most recent) and −12m. Not the −40m or −2h deploys, nor the payments deploy at −8m.
 * - payments PaymentLatencyHigh, acknowledged with a note. Suspect: the deploy at −8m.
 * - search IndexLag, resolved with a note. No suspects.
 * - search NoSuggestionsReturned, open. No suspects.
 */
export async function seedDatabase({ now = new Date() } = {}) {
  const ago = (minutes) => new Date(now.getTime() - minutes * MIN);
  const models = [Service, Deploy, Incident];

  // deleteMany rather than drop, so the indexes (incl. the partial unique one) stay in place.
  await Promise.all(models.map((model) => model.syncIndexes()));
  await Promise.all(models.map((model) => model.deleteMany({})));

  await Service.create([
    {
      name: 'checkout-api',
      ownerTeam: 'Payments',
      onCall: 'payments-oncall@example.com',
      runbookUrl: 'https://runbooks.example.com/checkout-api',
    },
    {
      name: 'payments',
      ownerTeam: 'Payments',
      onCall: 'payments-oncall@example.com',
      runbookUrl: 'https://runbooks.example.com/payments',
    },
    { name: 'search', ownerTeam: 'Discovery', onCall: 'discovery-oncall@example.com' },
  ]);

  await Deploy.insertMany([
    { service: 'checkout-api', version: 'v1.40.0', commitSha: '3f9c2a1', author: 'priya', deployedAt: ago(120) },
    { service: 'checkout-api', version: 'v1.41.0', commitSha: '8b1e7d4', author: 'tomas', deployedAt: ago(40) },
    { service: 'checkout-api', version: 'v1.42.0', commitSha: 'c47a09e', author: 'priya', deployedAt: ago(12) },
    { service: 'checkout-api', version: 'v1.42.1', commitSha: 'e2d5b88', author: 'alex', deployedAt: ago(3) },
    { service: 'payments', version: 'v3.7.0', commitSha: '91aa3cf', author: 'jordan', deployedAt: ago(8) },
    { service: 'search', version: 'v0.18.2', commitSha: '5d0f6b2', author: 'kim', deployedAt: ago(180) },
  ]);

  // checkout-api: open, firing repeatedly since 1 minute ago.
  const checkoutAlert = {
    service: 'checkout-api',
    alertname: 'HighErrorRate',
    title: 'Checkout 5xx rate above 5%',
    severity: 'critical',
    labels: { region: 'eu-west-1', env: 'prod' },
    startsAt: ago(1),
  };
  const { incident: checkout } = await ingestAlert(checkoutAlert, { now: ago(1) });
  await ingestAlert(checkoutAlert, { now: ago(0.5) });
  await ingestAlert(checkoutAlert, { now });

  // payments: acknowledged.
  const paymentsAlert = {
    service: 'payments',
    alertname: 'PaymentLatencyHigh',
    title: 'p99 payment latency above 2s',
    severity: 'warning',
    labels: { env: 'prod' },
    startsAt: ago(5),
  };
  const { incident: payments } = await ingestAlert(paymentsAlert, { now: ago(5) });
  await ingestAlert(paymentsAlert, { now: ago(2) });
  await transitionStatus(
    payments._id,
    { status: 'acknowledged', note: 'Looking at the v3.7.0 rollout' },
    { now: ago(3) },
  );

  // search: resolved two hours ago.
  const { incident: indexLag } = await ingestAlert(
    { service: 'search', alertname: 'IndexLag', title: 'Search index lag above 10 min', severity: 'info', startsAt: ago(120) },
    { now: ago(120) },
  );
  await transitionStatus(indexLag._id, { status: 'resolved', note: 'Reindex finished' }, { now: ago(90) });

  // search: open, no deploys in its window.
  await ingestAlert(
    { service: 'search', alertname: 'NoSuggestionsReturned', severity: 'warning', startsAt: ago(10) },
    { now: ago(10) },
  );

  return {
    services: await Service.countDocuments(),
    deploys: await Deploy.countDocuments(),
    incidents: await Incident.countDocuments(),
    checkoutIncidentId: String(checkout._id),
  };
}
