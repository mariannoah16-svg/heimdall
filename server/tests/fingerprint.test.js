import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Incident } from '../src/models/Incident.js';
import { fingerprint } from '../src/services/incident.service.js';

describe('fingerprint()', () => {
  it('is sha256 hex of "service:alertname-lowercased"', () => {
    const expected = createHash('sha256').update('checkout-api:highlatency').digest('hex');

    expect(fingerprint('checkout-api', 'HighLatency')).toBe(expected);
    expect(fingerprint('checkout-api', 'HighLatency')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic', () => {
    expect(fingerprint('search', 'IndexLag')).toBe(fingerprint('search', 'IndexLag'));
  });

  it('ignores alertname case', () => {
    expect(fingerprint('search', 'INDEXLAG')).toBe(fingerprint('search', 'indexlag'));
  });

  it('differs by service', () => {
    expect(fingerprint('search', 'HighLatency')).not.toBe(fingerprint('checkout-api', 'HighLatency'));
  });

  it('differs by alertname', () => {
    expect(fingerprint('search', 'HighLatency')).not.toBe(fingerprint('search', 'HighErrorRate'));
  });
});

describe('Incident fingerprint index', () => {
  const base = (overrides = {}) => ({
    fingerprint: fingerprint('search', 'IndexLag'),
    service: 'search',
    alertname: 'IndexLag',
    title: 'Index lag',
    severity: 'warning',
    labels: {},
    status: 'open',
    isOpen: true,
    firstSeenAt: new Date(),
    lastSeenAt: new Date(),
    occurrences: 1,
    timeline: [],
    ...overrides,
  });

  it('is unique only among open incidents', async () => {
    const indexes = await Incident.listIndexes();
    const index = indexes.find((i) => i.name === 'fingerprint_open_unique');

    expect(index).toMatchObject({
      key: { fingerprint: 1 },
      unique: true,
      partialFilterExpression: { isOpen: true },
    });
  });

  it('rejects a second open incident with the same fingerprint', async () => {
    await Incident.create(base());

    await expect(Incident.create(base())).rejects.toMatchObject({ code: 11000 });
  });

  it('allows any number of resolved incidents alongside one open one', async () => {
    await Incident.create(base({ status: 'resolved', isOpen: false, resolvedAt: new Date() }));
    await Incident.create(base({ status: 'resolved', isOpen: false, resolvedAt: new Date() }));
    await Incident.create(base());

    expect(await Incident.countDocuments()).toBe(3);
  });
});
