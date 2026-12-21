import { Router } from 'express';
import { getIncident, listIncidents, updateIncidentStatus } from '../controllers/incidents.controller.js';
import { jsonBody } from '../middleware/jsonBody.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { listIncidentsQuery, updateStatusBody } from '../validators/incident.js';

export default function incidentRoutes({ guards }) {
  const router = Router();

  router.get('/', validate({ query: listIncidentsQuery }), listIncidents);
  router.get('/:id', validate({ params: idParams }), getIncident);
  router.patch(
    '/:id/status',
    guards.write,
    jsonBody,
    validate({ params: idParams, body: updateStatusBody }),
    updateIncidentStatus,
  );

  return router;
}
