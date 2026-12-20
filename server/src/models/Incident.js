import mongoose from 'mongoose';
import { SERVICE_NAME_RE } from '../utils/patterns.js';

export const SEVERITIES = ['critical', 'warning', 'info'];
export const STATUSES = ['open', 'acknowledged', 'resolved'];
export const TIMELINE_TYPES = ['alert', 'status', 'note'];

const timelineEntrySchema = new mongoose.Schema(
  {
    at: { type: Date, required: true },
    type: { type: String, required: true, enum: TIMELINE_TYPES },
    message: { type: String, required: true, maxlength: 1000 },
  },
  { _id: false },
);

// No schema defaults on the fields alert ingest writes (status, isOpen, occurrences,
// firstSeenAt, lastSeenAt). incident.service sets each one with exactly one update
// operator, and a default could otherwise surface as a conflicting $setOnInsert.
const incidentSchema = new mongoose.Schema(
  {
    fingerprint: { type: String, required: true },
    service: { type: String, required: true, match: SERVICE_NAME_RE },
    alertname: { type: String, required: true, maxlength: 200 },
    title: { type: String, required: true, maxlength: 300 },
    severity: { type: String, required: true, enum: SEVERITIES },
    labels: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, required: true, enum: STATUSES },
    isOpen: { type: Boolean, required: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true },
    occurrences: { type: Number, required: true, min: 1 },
    resolvedAt: { type: Date },
    // Bounded: repeated alerts increment occurrences instead of adding entries,
    // so only the first alert, status changes and notes are recorded here.
    timeline: { type: [timelineEntrySchema], default: undefined },
  },
  { versionKey: false, minimize: false },
);

// At most one open incident per fingerprint. Resolved incidents fall outside the
// partial filter, so the next matching alert can open a fresh incident.
incidentSchema.index(
  { fingerprint: 1 },
  { unique: true, partialFilterExpression: { isOpen: true }, name: 'fingerprint_open_unique' },
);
incidentSchema.index({ status: 1, lastSeenAt: -1 });

export const Incident = mongoose.model('Incident', incidentSchema);
