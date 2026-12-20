import { ingestAlert } from '../services/incident.service.js';

/** POST /api/alerts: 201 when it opened a new incident, 200 when it was deduplicated into an open one. */
export async function postAlert(req, res) {
  const { incident, created } = await ingestAlert(req.validated.body);
  res.status(created ? 201 : 200).json({ incident, created });
}
