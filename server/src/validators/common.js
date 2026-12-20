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

/** How far into the future a sender's clock may be before a timestamp is rejected. */
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;

/**
 * An ISO 8601 date-time with Z or an offset, e.g. "2026-12-20T10:00:00Z", parsed to
 * a Date and rejected if it's more than 5 minutes in the future. Shared by deploys
 * (deployedAt) and alerts (startsAt), so a skewed clock can't shift the correlation window.
 */
export const pastTimestamp = z.iso
  .datetime({ offset: true, error: 'Must be an ISO 8601 date-time, e.g. 2026-12-20T10:00:00Z' })
  .transform((value) => new Date(value))
  .refine((date) => date.getTime() <= Date.now() + MAX_FUTURE_SKEW_MS, {
    error: 'Must not be more than 5 minutes in the future',
  });

export const objectId =z.string().regex(/^[0-9a-f]{24}$/i, 'Must be a valid id');

export const idParams = z.object({ id: objectId });
