import { rateLimit } from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

const WINDOW_MS = 60 * 1000;

function limiter(name, perMinute) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: perMinute,
    // RateLimit / RateLimit-Policy headers (IETF draft 8), plus Retry-After on 429.
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier: name,
    // Keyed on req.ip, which is the real client only when `trust proxy` matches the
    // number of proxies in front of the app (1 on Render; see createApp).
    handler: (_req, _res, next, options) => {
      next(
        new ApiError(429, 'RATE_LIMITED', `Too many requests: limit is ${options.limit} per minute`, {
          limit: options.limit,
          windowSeconds: options.windowMs / 1000,
        }),
      );
    },
  });
}

/**
 * Per-IP limits:
 * - ingest (POST /api/alerts, /api/deploys): high, so an alert storm from one
 *   Alertmanager is not dropped;
 * - write (UI writes: POST /api/services, PATCH /api/incidents/:id/status): low;
 * - demo (POST /api/demo/simulate, demo mode only): very low, since it needs no token.
 * Each call builds fresh in-memory stores, so every app instance counts on its own.
 */
export function createLimiters({ ingestPerMinute, writePerMinute, demoPerMinute = 6 }) {
  return {
    demo: limiter('demo', demoPerMinute),
    ingest: limiter('ingest', ingestPerMinute),
    write: limiter('write', writePerMinute),
  };
}
