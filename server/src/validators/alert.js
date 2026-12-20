import { z } from 'zod';
import { SEVERITIES } from '../models/Incident.js';
import { pastTimestamp, requiredText, serviceName } from './common.js';

/** Prometheus-style label names. This also keeps "." and "$" out of stored keys. */
const LABEL_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_LABELS = 50;

const labels = z
  .record(
    z.string().max(100).regex(LABEL_NAME_RE, 'Label names must match [A-Za-z_][A-Za-z0-9_]*'),
    z.string().max(1000),
  )
  .refine((value) => Object.keys(value).length <= MAX_LABELS, {
    error: `At most ${MAX_LABELS} labels`,
  });

export const ingestAlertBody = z.object({
  service: serviceName,
  alertname: requiredText('Alert name', 200),
  // Defaults to alertname (applied in incident.service).
  title: z.string().trim().max(300).optional(),
  severity: z.enum(SEVERITIES, { error: `Severity must be one of: ${SEVERITIES.join(', ')}` }),
  labels: labels.optional(),
  // When the alert started at the source. Defaults to the time received.
  startsAt: pastTimestamp.optional(),
});
