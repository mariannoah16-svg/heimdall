import { z } from 'zod';
import { STATUSES } from '../models/Incident.js';
import { serviceName } from './common.js';

/** "open" or "open,acknowledged": one status or a comma-separated list, de-duplicated. */
const statusList = z
  .string()
  .trim()
  .min(1)
  .transform((value) => [...new Set(value.split(',').map((s) => s.trim()))])
  .pipe(z.array(z.enum(STATUSES, { error: `Each status must be one of: ${STATUSES.join(', ')}` })));

export const listIncidentsQuery = z.object({
  status: statusList.optional(),
  service: serviceName.optional(),
});

// Every status value is accepted here. Whether the move is allowed is a 409
// decided by the current status, not a 400.
export const updateStatusBody = z.object({
  status: z.enum(STATUSES, { error: `Status must be one of: ${STATUSES.join(', ')}` }),
  note: z.string().trim().max(1000, 'Note must be at most 1000 characters').optional(),
});
