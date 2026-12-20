import { Router } from 'express';
import { postAlert } from '../controllers/alerts.controller.js';
import { validate } from '../middleware/validate.js';
import { ingestAlertBody } from '../validators/alert.js';

const router = Router();

router.post('/', validate({ body: ingestAlertBody }), postAlert);

export default router;
