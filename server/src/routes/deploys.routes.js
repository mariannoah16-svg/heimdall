import { Router } from 'express';
import { createDeploy, listDeploys } from '../controllers/deploys.controller.js';
import { validate } from '../middleware/validate.js';
import { createDeployBody, listDeploysQuery } from '../validators/deploy.js';

const router = Router();

router.get('/', validate({ query: listDeploysQuery }), listDeploys);
router.post('/', validate({ body: createDeployBody }), createDeploy);

export default router;
