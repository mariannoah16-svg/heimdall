import { Router } from 'express';
import { createService, listServices } from '../controllers/services.controller.js';
import { jsonBody } from '../middleware/jsonBody.js';
import { validate } from '../middleware/validate.js';
import { createServiceBody } from '../validators/service.js';

export default function serviceRoutes({ guards }) {
  const router = Router();

  router.get('/', listServices);
  router.post('/', guards.write, jsonBody, validate({ body: createServiceBody }), createService);

  return router;
}
