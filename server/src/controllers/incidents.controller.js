import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';
import { findLatestSuspects, findSuspectDeploys } from '../services/correlation.service.js';
import { transitionStatus } from '../services/incident.service.js';
import { ApiError } from '../utils/ApiError.js';

const LIST_LIMIT = 100;

/** Counts over all open + acknowledged incidents. The percentage is 0 when there are none. */
function summarize(active, suspects) {
  const open = active.filter((incident) => incident.status === 'open');
  const withSuspect = active.filter((incident) => suspects.get(String(incident._id)));
  return {
    openCritical: open.filter((incident) => incident.severity === 'critical').length,
    openWarning: open.filter((incident) => incident.severity === 'warning').length,
    acknowledged: active.length - open.length,
    openWithSuspectPct: active.length === 0 ? 0 : Math.round((withSuspect.length / active.length) * 100),
  };
}

/**
 * GET /api/incidents?status=open,acknowledged&service= → { incidents, summary }
 *
 * incidents: most recently seen first, at most 100, without timelines, each with its
 * suspectDeploy (or null). summary ignores the filters. Both come from one Deploy query
 * over the returned rows plus every active incident.
 */
export async function listIncidents(req, res) {
  const { status, service } = req.validated.query;
  const filter = {};
  if (status) filter.status = { $in: status };
  if (service) filter.service = service;

  const [rows, active] = await Promise.all([
    Incident.find(filter, { timeline: 0 }).sort({ lastSeenAt: -1, _id: -1 }).limit(LIST_LIMIT).lean(),
    Incident.find(
      { status: { $in: ['open', 'acknowledged'] } },
      { service: 1, severity: 1, status: 1, firstSeenAt: 1 },
    ).lean(),
  ]);

  const union = new Map([...active, ...rows].map((incident) => [String(incident._id), incident]));
  const suspects = await findLatestSuspects([...union.values()]);

  res.json({
    incidents: rows.map((incident) => ({ ...incident, suspectDeploy: suspects.get(String(incident._id)) ?? null })),
    summary: summarize(active, suspects),
  });
}

/** GET /api/incidents/:id → { incident, service, suspectDeploys } */
export async function getIncident(req, res) {
  const incident = await Incident.findById(req.validated.params.id).lean();
  if (!incident) throw ApiError.notFound('Incident not found');

  const [service, suspectDeploys] = await Promise.all([
    Service.findOne({ name: incident.service }).lean(),
    findSuspectDeploys(incident),
  ]);
  res.json({ incident, service, suspectDeploys });
}

/** PATCH /api/incidents/:id/status { status, note? } */
export async function updateIncidentStatus(req, res) {
  const incident = await transitionStatus(req.validated.params.id, req.validated.body);
  res.json({ incident });
}
