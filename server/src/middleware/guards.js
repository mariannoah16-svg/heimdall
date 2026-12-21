import { createLimiters } from './rateLimits.js';
import { requireIngestToken } from './requireIngestToken.js';

/**
 * What each kind of write route runs first. The limit comes before the token check, so
 * token guessing is limited too.
 */
export function createGuards({ rateLimits, ingestToken }) {
  const limiters = createLimiters(rateLimits);
  return {
    ingest: [limiters.ingest, requireIngestToken(ingestToken)],
    write: [limiters.write],
    demo: [limiters.demo],
  };
}
