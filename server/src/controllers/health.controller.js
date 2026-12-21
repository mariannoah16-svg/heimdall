import mongoose from 'mongoose';

export function getHealth(req, res) {
  const dbUp = mongoose.connection.readyState === 1;
  res.status(dbUp ? 200 : 503).json({
    status: dbUp ? 'ok' : 'degraded',
    db: dbUp ? 'up' : 'down',
    uptimeSeconds: Math.round(process.uptime()),
    // True when POST /api/alerts and /api/deploys need a Bearer token; the client
    // then hides the "Record deploy" form.
    ingestAuth: Boolean(req.app.locals.ingestAuth),
    // True when POST /api/demo/simulate exists; the client then shows its button.
    demoMode: Boolean(req.app.locals.demoMode),
  });
}
