import { Router } from 'express';
import { createDeploy, listDeploys } from '../controllers/deploys.controller.js';
import { jsonBody } from '../middleware/jsonBody.js';
import { validate } from '../middleware/validate.js';
import { createDeployBody, listDeploysQuery } from '../validators/deploy.js';

export default function deployRoutes({ guards }) {
  const router = Router();

  router.get('/', validate({ query: listDeploysQuery }), listDeploys);
  router.post('/', guards.ingest, jsonBody, validate({ body: createDeployBody }), createDeploy);

  return router;
}
