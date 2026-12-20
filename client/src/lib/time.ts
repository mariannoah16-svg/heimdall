// The API stores and returns UTC (ISO 8601). Everything shown is in the viewer's local time.

const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** "Dec 20, 2026, 3:45 PM" in the viewer's locale and timezone. */
export function formatDateTime(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/** "12 min before first alert", or "at first alert" for 0. */
export function formatMinutesBefore(minutes: number): string {
  return minutes === 0 ? 'at first alert' : `${minutes} min before first alert`;
}

/**
 * Converts a <input type="datetime-local"> value ("2026-12-20T15:30", local time)
 * to an ISO UTC string. Returns undefined for an empty input.
 */
export function localInputToIso(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}
