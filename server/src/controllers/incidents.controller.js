import { Incident } from '../models/Incident.js';
import { Service } from '../models/Service.js';
import { findSuspectDeploys } from '../services/correlation.service.js';
import { transitionStatus } from '../services/incident.service.js';
import { ApiError } from '../utils/ApiError.js';

const LIST_LIMIT = 100;

/** GET /api/incidents?status=open,acknowledged&service=: most recently seen first, at most 100, without timelines. */
export async function listIncidents(req, res) {
  const { status, service } = req.validated.query;
  const filter = {};
  if (status) filter.status = { $in: status };
  if (service) filter.service = service;

  const incidents = await Incident.find(filter, { timeline: 0 })
    .sort({ lastSeenAt: -1, _id: -1 })
    .limit(LIST_LIMIT)
    .lean();
  res.json({ incidents });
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
