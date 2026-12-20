import mongoose from 'mongoose';
import { isHttpUrl, SERVICE_NAME_MAX, SERVICE_NAME_RE } from '../utils/patterns.js';

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: SERVICE_NAME_MAX,
      match: [SERVICE_NAME_RE, 'Service name must be lowercase kebab-case'],
    },
    ownerTeam: { type: String, required: true, trim: true, maxlength: 100 },
    onCall: { type: String, required: true, trim: true, maxlength: 200 },
    runbookUrl: {
      type: String,
      trim: true,
      validate: {
        validator: (value) => value == null || isHttpUrl(value),
        message: 'Runbook URL must be an http:// or https:// URL',
      },
    },
  },
  { timestamps: true, versionKey: false },
);

export const Service = mongoose.model('Service', serviceSchema);
