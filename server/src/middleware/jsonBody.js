import express from 'express';

/**
 * Parses a JSON body. Used on each route that takes one, after that route's guards, so
 * a request rejected with 401 or 429 never has its body parsed.
 */
export const jsonBody = express.json({ limit: '100kb' });
