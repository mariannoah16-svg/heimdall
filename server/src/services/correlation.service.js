import { Deploy } from '../models/Deploy.js';

export const DEFAULT_WINDOW_MINUTES = 30;
const MINUTE_MS = 60 * 1000;

/**
 * "What changed?": deploys to the incident's service in the window before its first
 * alert, newest first. The window is inclusive at both ends:
 *
 *   firstSeenAt − windowMinutes  ≤  deployedAt  ≤  firstSeenAt
 *
 * A deploy at exactly −30:00.000 counts, and one at −30:00.001 doesn't. The newest
 * suspect is marked isMostRecent. That marks a lead to check first, not a proven cause.
 *
 * Computed on read, so if firstSeenAt moves earlier (an alert arrives with an earlier
 * startsAt), the window moves with it.
 *
 * Uses the { service: 1, deployedAt: -1 } index.
 */
export async function findSuspectDeploys(incident, { windowMinutes = DEFAULT_WINDOW_MINUTES } = {}) {
  const anchor = new Date(incident.firstSeenAt);
  const windowStart = new Date(anchor.getTime() - windowMinutes * MINUTE_MS);

  const deploys = await Deploy.find({
    service: incident.service,
    deployedAt: { $gte: windowStart, $lte: anchor },
  })
    .sort({ deployedAt: -1, _id: -1 })
    .lean();

  return deploys.map((deploy, index) => ({
    ...deploy,
    minutesBeforeAlert: Math.round((anchor.getTime() - deploy.deployedAt.getTime()) / MINUTE_MS),
    isMostRecent: index === 0,
  }));
}
