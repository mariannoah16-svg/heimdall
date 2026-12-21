// Hand-mirrored from the server's API. Every timestamp is an ISO 8601 UTC string.

export type Severity = 'critical' | 'warning' | 'info';
export type IncidentStatus = 'open' | 'acknowledged' | 'resolved';

export interface Service {
  _id: string;
  name: string;
  ownerTeam: string;
  onCall: string;
  runbookUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Deploy {
  _id: string;
  service: string;
  version: string;
  commitSha: string;
  author: string;
  deployedAt: string;
}

export interface SuspectDeploy extends Deploy {
  minutesBeforeAlert: number;
  isMostRecent: boolean;
}

export interface TimelineEntry {
  at: string;
  type: 'alert' | 'status' | 'note';
  message: string;
}

export interface Incident {
  _id: string;
  fingerprint: string;
  service: string;
  alertname: string;
  title: string;
  severity: Severity;
  labels: Record<string, string>;
  status: IncidentStatus;
  isOpen: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  occurrences: number;
  resolvedAt?: string;
  /** Present on the detail endpoint only; lists omit it. */
  timeline?: TimelineEntry[];
}

/** A row on the board: an incident with the newest deploy in its window, if any. */
export interface IncidentListItem extends Incident {
  suspectDeploy: Pick<SuspectDeploy, 'version' | 'commitSha' | 'minutesBeforeAlert'> | null;
}

/** Over all open + acknowledged incidents, whatever the list is filtered to. */
export interface IncidentSummary {
  openCritical: number;
  openWarning: number;
  acknowledged: number;
  openWithSuspectPct: number;
}

export interface IncidentDetail {
  incident: Incident & { timeline: TimelineEntry[] };
  /** null if the service has since been removed. */
  service: Service | null;
  suspectDeploys: SuspectDeploy[];
}

export interface NewService {
  name: string;
  ownerTeam: string;
  onCall: string;
  runbookUrl?: string;
}

export interface NewDeploy {
  service: string;
  version: string;
  commitSha: string;
  author: string;
  deployedAt?: string;
}

export interface Health {
  status: 'ok' | 'degraded';
  db: 'up' | 'down';
  uptimeSeconds: number;
  /** True when POST /api/alerts and /api/deploys need a Bearer token (always in production). */
  ingestAuth: boolean;
  /** True when POST /api/demo/simulate is available. */
  demoMode: boolean;
}

export interface ApiErrorDetails {
  fieldErrors?: Record<string, string[]>;
  formErrors?: string[];
  keyValue?: Record<string, unknown>;
  [key: string]: unknown;
}
