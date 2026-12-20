import { createHash, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';

const BEARER_RE = /^Bearer +(\S+) *$/i;

// Hashing both sides gives equal-length buffers, so timingSafeEqual never throws
// and the comparison time does not depend on how long the presented token is.
const digest = (value) => createHash('sha256').update(value, 'utf8').digest();

/**
 * Guards machine-to-machine ingest routes with a shared secret sent as
 * `Authorization: Bearer <token>`. With no token configured (allowed in
 * development and test only; env.js enforces it in production) it lets every
 * request through.
 */
export function requireIngestToken(token) {
  if (!token) {
    return (_req, _res, next) => next();
  }

  const expected = digest(token);

  return (req, res, next) => {
    const match = BEARER_RE.exec(req.get('authorization') ?? '');
    if (match && timingSafeEqual(digest(match[1]), expected)) {
      return next();
    }

    res.set('WWW-Authenticate', 'Bearer');
    return next(
      new ApiError(
        401,
        'UNAUTHORIZED',
        match ? 'Invalid ingest token' : 'Missing ingest token: send "Authorization: Bearer <INGEST_TOKEN>"',
      ),
    );
  };
}
