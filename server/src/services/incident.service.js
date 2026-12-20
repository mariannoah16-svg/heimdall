import { createHash } from 'node:crypto';
import { Incident } from '../models/Incident.js';
import { ApiError } from '../utils/ApiError.js';
import { assertServiceExists } from './serviceRegistry.js';

const DUPLICATE_KEY = 11000;

/** For each target status, the statuses it may be reached from. Nothing moves back to open. */
const ALLOWED_FROM = {
  open: [],
  acknowledged: ['open'],
  resolved: ['open', 'acknowledged'],
};

const STATUS_MESSAGES = {
  acknowledged: 'Acknowledged',
  resolved: 'Resolved',
};

/**
 * Identifies "the same alert" across repeats: sha256 of `${service}:${alertname}`,
 * with alertname lowercased. The service name is already lowercase kebab-case
 * (validated on input).
 */
export function fingerprint(service, alertname) {
  return createHash('sha256').update(`${service}:${alertname.toLowerCase()}`).digest('hex');
}

/**
 * Records an alert. It either opens a new incident or adds to the open one with the
 * same fingerprint, in one atomic upsert:
 *
 * - $setOnInsert: the fields fixed when the incident opens, including the single
 *   "alert" timeline entry. Repeats never add timeline entries.
 * - $inc occurrences.
 * - $min firstSeenAt: the earliest startsAt seen, which anchors the "what changed?" window.
 * - $max lastSeenAt: when we last received it. Senders re-POST with the original
 *   startsAt, so startsAt alone would freeze lastSeenAt.
 *
 * firstSeenAt and lastSeenAt each come from exactly one operator, never also from
 * $setOnInsert, because MongoDB rejects two operators on the same path.
 *
 * Two concurrent first alerts can both try to insert. The partial unique index lets
 * one win, and the loser gets 11000. Retrying once then matches the winner's
 * document and counts as a repeat.
 *
 * @returns {Promise<{ incident: object, created: boolean }>}
 */
export async function ingestAlert(input, { now = new Date() } = {}) {
  await assertServiceExists(input.service);

  const at = input.startsAt ?? now;
  const title = input.title || input.alertname;
  const filter = { fingerprint: fingerprint(input.service, input.alertname), isOpen: true };
  const update = {
    $setOnInsert: {
      service: input.service,
      alertname: input.alertname,
      title,
      severity: input.severity,
      labels: input.labels ?? {},
      status: 'open',
      isOpen: true,
      timeline: [{ at, type: 'alert', message: `Alert fired: ${title}` }],
    },
    $inc: { occurrences: 1 },
    $min: { firstSeenAt: at },
    // max(now, at) keeps lastSeenAt >= firstSeenAt when startsAt is slightly ahead (clock skew).
    $max: { lastSeenAt: at > now ? at : now },
  };
  const options = {
    upsert: true,
    returnDocument: 'after',
    includeResultMetadata: true,
    setDefaultsOnInsert: false,
  };

  const upsert = async () => {
    const result = await Incident.findOneAndUpdate(filter, update, options).lean();
    return { incident: result.value, created: !result.lastErrorObject?.updatedExisting };
  };

  try {
    return await upsert();
  } catch (err) {
    if (err?.code !== DUPLICATE_KEY) throw err;
    // Lost the insert race. A second 11000 propagates to errorHandler as 409.
    return await upsert();
  }
}

/**
 * Moves an incident to `status`: open→acknowledged, open→resolved or
 * acknowledged→resolved. Anything else is 409.
 *
 * The allowed source statuses are part of the query, so the check and the write are
 * a single atomic operation. Two concurrent requests can't both act on the same
 * starting state.
 * Resolving sets isOpen false, which takes the incident out of the partial unique
 * index, so the next matching alert opens a new incident.
 *
 * @returns {Promise<object>} the updated incident
 */
export async function transitionStatus(id, { status, note }, { now = new Date() } = {}) {
  const allowedFrom = ALLOWED_FROM[status];
  const entries = [{ at: now, type: 'status', message: STATUS_MESSAGES[status] ?? status }];
  if (note) entries.push({ at: now, type: 'note', message: note });

  const updated =
    allowedFrom.length === 0
      ? null
      : await Incident.findOneAndUpdate(
          { _id: id, status: { $in: allowedFrom } },
          {
            $set: {
              status,
              isOpen: status !== 'resolved',
              ...(status === 'resolved' ? { resolvedAt: now } : {}),
            },
            $push: { timeline: { $each: entries } },
          },
          { returnDocument: 'after' },
        ).lean();

  if (updated) return updated;

  const current = await Incident.findById(id, { status: 1 }).lean();
  if (!current) throw ApiError.notFound('Incident not found');
  throw ApiError.conflict(
    'INVALID_TRANSITION',
    `Cannot change status from ${current.status} to ${status}`,
    { currentStatus: current.status, requestedStatus: status },
  );
}
