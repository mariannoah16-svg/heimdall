import { Deploy } from '../models/Deploy.js';

export const DEFAULT_WINDOW_MINUTES = 30;
const MINUTE_MS = 60 * 1000;

/**
 * The "what changed?" window for an incident, inclusive at both ends:
 *
 *   firstSeenAt − windowMinutes  ≤  deployedAt  ≤  firstSeenAt
 *
 * A deploy at exactly −30:00.000 counts, and one at −30:00.001 doesn't.
 */
function windowOf(incident, windowMinutes = DEFAULT_WINDOW_MINUTES) {
  const end = new Date(incident.firstSeenAt);
  return { start: new Date(end.getTime() - windowMinutes * MINUTE_MS), end };
}

/**
 * The newest deploy in the window, from one service's deploys sorted newest first.
 * Binary search for the first one not after the window's end: if that is too old,
 * every later one is older still. Keeps the board fast with thousands of incidents.
 */
function newestInWindow(deploys, { start, end }) {
  let low = 0;
  let high = deploys.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (deploys[middle].deployedAt <= end) high = middle;
    else low = middle + 1;
  }
  const newest = deploys[low];
  return newest && newest.deployedAt >= start ? newest : null;
}

const minutesBefore = (deploy, { end }) => Math.round((end.getTime() - deploy.deployedAt.getTime()) / MINUTE_MS);

const NEWEST_FIRST = { deployedAt: -1, _id: -1 };

/**
 * "What changed?": deploys to the incident's service in the window before its first
 * alert, newest first. The newest suspect is marked isMostRecent. That marks a lead to
 * check first, not a proven cause.
 *
 * Computed on read, so if firstSeenAt moves earlier (an alert arrives with an earlier
 * startsAt), the window moves with it.
 *
 * Uses the { service: 1, deployedAt: -1 } index.
 */
export async function findSuspectDeploys(incident, { windowMinutes = DEFAULT_WINDOW_MINUTES } = {}) {
  const window = windowOf(incident, windowMinutes);

  const deploys = await Deploy.find({
    service: incident.service,
    deployedAt: { $gte: window.start, $lte: window.end },
  })
    .sort(NEWEST_FIRST)
    .lean();

  return deploys.map((deploy, index) => ({
    ...deploy,
    minutesBeforeAlert: minutesBefore(deploy, window),
    isMostRecent: index === 0,
  }));
}

/**
 * The most recent suspect deploy for each of many incidents, with one Deploy query
 * for all of them (none when there are no incidents). The query covers every service
 * and the widest time range needed; each incident's own window is then applied in memory.
 *
 * @returns {Promise<Map<string, { version: string, commitSha: string, minutesBeforeAlert: number } | null>>}
 *   keyed by incident id
 */
export async function findLatestSuspects(incidents) {
  if (incidents.length === 0) return new Map();

  const windows = incidents.map((incident) => windowOf(incident));
  const earliest = windows.reduce((min, { start }) => (start < min ? start : min), windows[0].start);
  const latest = windows.reduce((max, { end }) => (end > max ? end : max), windows[0].end);

  const deploys = await Deploy.find(
    {
      service: { $in: [...new Set(incidents.map((incident) => String(incident.service)))] },
      deployedAt: { $gte: earliest, $lte: latest },
    },
    { service: 1, version: 1, commitSha: 1, deployedAt: 1 },
  )
    .sort(NEWEST_FIRST)
    .lean();

  // Grouped once by service, keeping the newest-first order within each group.
  const byService = Map.groupBy(deploys, (deploy) => String(deploy.service));

  return new Map(
    incidents.map((incident, index) => {
      const window = windows[index];
      const suspect = newestInWindow(byService.get(String(incident.service)) ?? [], window);
      return [
        String(incident._id),
        suspect
          ? {
              version: suspect.version,
              commitSha: suspect.commitSha,
              minutesBeforeAlert: minutesBefore(suspect, window),
            }
          : null,
      ];
    }),
  );
}
