import { simulateIncident } from '../services/demo.service.js';

/** POST /api/demo/simulate → 201 { incidentId }. Ignores the request entirely. */
export async function simulate(_req, res) {
  res.status(201).json({ incidentId: await simulateIncident() });
}
