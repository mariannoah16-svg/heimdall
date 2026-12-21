import { Router } from 'express';
import { simulate } from '../controllers/demo.controller.js';

/** Mounted in demo mode only. No body parser, because the simulator takes no input. */
export default function demoRoutes({ guards }) {
  const router = Router();

  router.post('/simulate', guards.demo, simulate);

  return router;
}
