import { Router } from 'express';
import alertRoutes from './alerts.routes.js';
import deployRoutes from './deploys.routes.js';
import healthRoutes from './health.routes.js';
import incidentRoutes from './incidents.routes.js';
import serviceRoutes from './services.routes.js';

const router = Router();

router.use('/health', healthRoutes);
router.use('/services', serviceRoutes);
router.use('/deploys', deployRoutes);
router.use('/alerts', alertRoutes);
router.use('/incidents', incidentRoutes);

export default router;
