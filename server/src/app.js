import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import { env, isProduction } from './config/env.js';
import { simulate } from './controllers/demo.controller.js';
import { errorHandler } from './middleware/errorHandler.js';
import { notFound } from './middleware/notFound.js';
import { createLimiters } from './middleware/rateLimits.js';
import { requireIngestToken } from './middleware/requireIngestToken.js';
import apiRoutes from './routes/index.js';

const DEFAULT_CLIENT_DIST = fileURLToPath(new URL('../../client/dist', import.meta.url));

/** Machine-to-machine endpoints guarded by INGEST_TOKEN and the ingest rate limit. */
export const INGEST_PATHS = ['/api/alerts', '/api/deploys'];

const DEFAULT_RATE_LIMITS = {
  ingestPerMinute: env.RATE_LIMIT_INGEST_PER_MIN,
  writePerMinute: env.RATE_LIMIT_WRITE_PER_MIN,
};

/**
 * Builds the Express app, with no listen and no DB connect (server.js does both).
 *
 * With serveClient (on in production) it also serves the built client and falls back
 * to index.html for client-side routes. One Render service, same origin, so no CORS.
 *
 * Order matters:
 * 0. security headers (helmet), so even 401/429/404 responses carry them
 * 1. rate limits on write routes, then the ingest token check, both before body
 *    parsing, so rejected bodies are never parsed (and token guessing is limited)
 * 2. /api routes
 * 3. the /api 404, so an API typo gets JSON, never index.html
 * 4. static files and the SPA fallback
 * 5. the global 404 and the error handler
 */
// ingestToken: null turns the check off (an omitted/undefined value uses env.INGEST_TOKEN).
export function createApp({
  serveClient = isProduction,
  clientDist = DEFAULT_CLIENT_DIST,
  ingestToken = env.INGEST_TOKEN,
  rateLimits = DEFAULT_RATE_LIMITS,
  demoMode = env.DEMO_MODE,
  // Render puts exactly one proxy in front of the app. Trusting one hop makes req.ip
  // (and so the rate-limit key) the real client; trusting none in development stops
  // a client from choosing its own key with a forged X-Forwarded-For.
  trustProxy = isProduction ? 1 : false,
} = {}) {
  const app = express();

  // Security headers for every response, API and client alike. The CSP allows only
  // same-origin resources; helmet's other defaults (script-src 'self',
  // object-src 'none', frame-ancestors 'self', …) stay. upgrade-insecure-requests is
  // off: Render serves HTTPS anyway, and it would break a local production check
  // over plain http://localhost.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          upgradeInsecureRequests: null,
        },
      },
    }),
  );
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);
  // Read by GET /api/health so the client knows whether ingest needs a token.
  app.locals.ingestAuth = Boolean(ingestToken);
  // Likewise, so the client knows whether to offer "Simulate an incident".
  app.locals.demoMode = demoMode;

  const limiters = createLimiters(rateLimits);
  app.post(INGEST_PATHS, limiters.ingest, requireIngestToken(ingestToken));
  app.post('/api/services', limiters.write);
  app.patch('/api/incidents/:id/status', limiters.write);
  // Unauthenticated, so it exists only in demo mode (otherwise the /api 404 answers).
  // Before express.json: it takes no input, so a body is never even parsed.
  if (demoMode) app.post('/api/demo/simulate', limiters.demo, simulate);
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
