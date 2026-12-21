import { Router } from 'express';
import alertRoutes from './alerts.routes.js';
import demoRoutes from './demo.routes.js';
import deployRoutes from './deploys.routes.js';
import healthRoutes from './health.routes.js';
import incidentRoutes from './incidents.routes.js';
import serviceRoutes from './services.routes.js';

/**
 * All /api routes. Every write route lists its own guard (see middleware/guards.js)
 * before its body parser.
 *
 * Don't guard a route by repeating its path somewhere else: Express can match the two
 * paths differently. "/api/alerts//" once reached the handler without the token check
 * that way.
 */
export default function createApiRoutes({ guards, demoMode }) {
  const router = Router();

  router.use('/health', healthRoutes);
  router.use('/services', serviceRoutes({ guards }));
  router.use('/deploys', deployRoutes({ guards }));
  router.use('/alerts', alertRoutes({ guards }));
  router.use('/incidents', incidentRoutes({ guards }));
  // Needs no token, so outside demo mode it doesn't exist (the /api 404 answers).
  if (demoMode) router.use('/demo', demoRoutes({ guards }));

  return router;
}
