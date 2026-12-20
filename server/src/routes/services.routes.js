import { Router } from 'express';
import { createService, listServices } from '../controllers/services.controller.js';
import { validate } from '../middleware/validate.js';
import { createServiceBody } from '../validators/service.js';

const router = Router();

router.get('/', listServices);
router.post('/', validate({ body: createServiceBody }), createService);

export default router;
