import { describe, expect, it } from 'vitest';
import { formatMinutesBefore, formatRelative, localInputToIso } from './time';

describe('localInputToIso', () => {
  it('reads a datetime-local value as local time and returns UTC', () => {
    const iso = localInputToIso('2026-12-20T10:30');
    const date = new Date(iso!);

    expect(iso).toMatch(/Z$/);
    expect([date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes()]).toEqual([
      2026, 11, 20, 10, 30,
    ]);
  });

  it('returns undefined for empty or invalid input', () => {
    expect(localInputToIso('')).toBeUndefined();
    expect(localInputToIso('not a date')).toBeUndefined();
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-12-20T12:00:00Z');

  it.each([
    ['2026-12-20T11:59:30Z', 'just now'],
    ['2026-12-20T11:55:00Z', '5 min ago'],
    ['2026-12-20T09:00:00Z', '3 h ago'],
    ['2026-12-18T12:00:00Z', '2 d ago'],
  ])('%s → %s', (iso, expected) => {
    expect(formatRelative(iso, now)).toBe(expected);
  });
});

describe('formatMinutesBefore', () => {
  it('describes the gap before the first alert', () => {
    expect(formatMinutesBefore(12)).toBe('12 min before first alert');
    expect(formatMinutesBefore(0)).toBe('at first alert');
  });
});
