import { z } from 'zod';
import { requiredText, serviceName } from './common.js';

const runbookUrl = z.url({
  protocol: /^https?$/,
  error: 'Runbook URL must be an http:// or https:// URL',
});

export const createServiceBody = z.object({
  name: serviceName,
  ownerTeam: requiredText('Owner team', 100),
  onCall: requiredText('On-call', 200),
  // Forms send "" for an empty optional field; treat that as "not provided".
  runbookUrl: z
    .union([z.literal(''), runbookUrl])
    .optional()
    .transform((value) => value || undefined),
});
