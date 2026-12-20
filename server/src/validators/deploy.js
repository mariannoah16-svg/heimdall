import { z } from 'zod';
import { COMMIT_SHA_RE } from '../utils/patterns.js';
import { pastTimestamp, requiredText, serviceName } from './common.js';

export const createDeployBody = z.object({
  service: serviceName,
  version: requiredText('Version', 100),
  commitSha: z
    .string()
    .trim()
    .toLowerCase()
    .regex(COMMIT_SHA_RE, 'Commit SHA must be 7–40 hexadecimal characters'),
  author: requiredText('Author', 100),
  // Optional: the model defaults to now. An explicit value allows backfilling.
  deployedAt: pastTimestamp.optional(),
});

export const listDeploysQuery = z.object({
  service: serviceName.optional(),
});
