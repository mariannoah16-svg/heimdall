import { describe, expect, it } from 'vitest';
import { seedDatabase } from '../scripts/seedData.js';
import { Incident } from '../src/models/Incident.js';
import { findSuspectDeploys } from '../src/services/correlation.service.js';

const now = new Date('2026-12-20T12:00:00.000Z');

describe('seedDatabase()', () => {
  it('creates 3 services, 6 deploys and 4 incidents in each status', async () => {
    const summary = await seedDatabase({ now });

    expect(summary).toMatchObject({ services: 3, deploys: 6, incidents: 4 });
    const statuses = (await Incident.find({}, { status: 1 }).lean()).map((i) => i.status).sort();
    expect(statuses).toEqual(['acknowledged', 'open', 'open', 'resolved']);
  });

  it('gives the checkout incident the −3m and −12m deploys, −3m most recent', async () => {
    const { checkoutIncidentId } = await seedDatabase({ now });
    const incident = await Incident.findById(checkoutIncidentId).lean();

    const suspects = await findSuspectDeploys(incident);

    expect(incident.occurrences).toBe(3);
    expect(suspects.map((d) => [d.version, d.isMostRecent])).toEqual([
      ['v1.42.1', true],
      ['v1.42.0', false],
    ]);
  });

  it('leaves the open search incident with no suspects', async () => {
    await seedDatabase({ now });
    const incident = await Incident.findOne({ alertname: 'NoSuggestionsReturned' }).lean();

    expect(await findSuspectDeploys(incident)).toEqual([]);
  });

  it('can run twice and ends in the same state', async () => {
    await seedDatabase({ now });
    const second = await seedDatabase({ now });

    expect(second).toMatchObject({ services: 3, deploys: 6, incidents: 4 });
  });
});
