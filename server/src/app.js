import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { isProduction } from './config/env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import apiRoutes from './routes/index.js';

const DEFAULT_CLIENT_DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

/**
 * Builds the Express app, with no listen and no DB connect (server.js does both).
 *
 * With serveClient (on in production) it also serves the built client and falls back
 * to index.html for client-side routes. One Render service, same origin, so no CORS.
 *
 * Order matters:
 * 1. /api routes
 * 2. the /api 404, so an API typo gets JSON, never index.html
 * 3. static files and the SPA fallback
 * 4. the global 404 and the error handler
 */
export function createApp({ serveClient = isProduction, clientDist = DEFAULT_CLIENT_DIST } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.use('/api', apiRoutes);
  app.use('/api', notFound);

  if (serveClient) {
    const indexHtml = join(clientDist, 'index.html');
    if (!existsSync(indexHtml)) {
      console.warn(`Client build not found at ${indexHtml}. Run "npm run build" first.`);
    }

    // Vite puts content hashes in asset file names, so they can be cached for good.
    app.use('/assets', express.static(join(clientDist, 'assets'), { immutable: true, maxAge: '1y', fallthrough: true }));
    app.use(express.static(clientDist, { index: false }));

    // Client-side routes (/, /incidents/:id, /deploys …) get index.html. A missing
    // file such as /assets/old.js falls through to a 404 rather than getting HTML.
    app.get('/{*splat}', (req, res, next) => {
      if (extname(req.path)) return next();
      res.set('Cache-Control', 'no-cache');
      res.sendFile(indexHtml);
    });
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export const app = createApp();

export default app;
