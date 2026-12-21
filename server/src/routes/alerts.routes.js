import { Router } from 'express';
import { postAlert } from '../controllers/alerts.controller.js';
import { jsonBody } from '../middleware/jsonBody.js';
import { validate } from '../middleware/validate.js';
import { ingestAlertBody } from '../validators/alert.js';

export default function alertRoutes({ guards }) {
  const router = Router();

  router.post('/', guards.ingest, jsonBody, validate({ body: ingestAlertBody }), postAlert);

  return router;
}
