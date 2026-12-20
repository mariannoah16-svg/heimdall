import mongoose from 'mongoose';
import { COMMIT_SHA_RE, SERVICE_NAME_RE } from '../utils/patterns.js';

const deploySchema = new mongoose.Schema(
  {
    service: { type: String, required: true, trim: true, match: SERVICE_NAME_RE },
    version: { type: String, required: true, trim: true, maxlength: 100 },
    commitSha: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: [COMMIT_SHA_RE, 'Commit SHA must be 7–40 hexadecimal characters'],
    },
    author: { type: String, required: true, trim: true, maxlength: 100 },
    deployedAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false },
);

// Serves both "deploys for a service, newest first" and the correlation window
// query (service + deployedAt range).
deploySchema.index({ service: 1, deployedAt: -1 });

export const Deploy = mongoose.model('Deploy', deploySchema);
