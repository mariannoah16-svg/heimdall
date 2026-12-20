import { z } from 'zod';
import { SERVICE_NAME_MAX, SERVICE_NAME_RE } from '../utils/patterns.js';

export const serviceName = z
  .string()
  .trim()
  .min(1, 'Service name is required')
  .max(SERVICE_NAME_MAX, `Service name must be at most ${SERVICE_NAME_MAX} characters`)
  .regex(SERVICE_NAME_RE, 'Use lowercase letters, digits and single hyphens, e.g. "checkout-api"');

/** A required, trimmed, non-empty string with a maximum length. */
export const requiredText = (label, max) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

export const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id');

export const idParams = z.object({ id: objectId });
