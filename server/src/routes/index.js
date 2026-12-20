import { Router } from 'express';
import deployRoutes from './deploys.routes.js';
import healthRoutes from './health.routes.js';
import serviceRoutes from './services.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/services', serviceRoutes);
router.use('/deploys', deployRoutes);

export default router;
