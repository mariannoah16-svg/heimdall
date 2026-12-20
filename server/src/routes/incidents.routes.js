import { Router } from 'express';
import { getIncident, listIncidents, updateIncidentStatus } from '../controllers/incidents.controller.js';
import { validate } from '../middleware/validate.js';
import { idParams } from '../validators/common.js';
import { listIncidentsQuery, updateStatusBody } from '../validators/incident.js';

const router = Router();

router.get('/', validate({ query: listIncidentsQuery }), listIncidents);
router.get('/:id', validate({ params: idParams }), getIncident);
router.patch('/:id/status', validate({ params: idParams, body: updateStatusBody }), updateIncidentStatus);

export default router;
