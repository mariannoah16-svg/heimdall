import type { IncidentListItem, IncidentStatus, Severity } from '../types';

const badge = 'inline-flex items-center rounded px-2 py-0.5 text-xs font-medium';

const severityStyles: Record<Severity, string> = {
  critical: 'bg-red-100 text-red-800',
  warning: 'bg-amber-100 text-amber-800',
  info: 'bg-sky-100 text-sky-800',
};

const statusStyles: Record<IncidentStatus, string> = {
  open: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  acknowledged: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  resolved: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`${badge} ${severityStyles[severity]}`}>{severity}</span>;
}

export function StatusBadge({ status }: { status: IncidentStatus }) {
  return <span className={`${badge} ${statusStyles[status]}`}>{status}</span>;
}

/** The newest deploy before the first alert: a lead to check first, not a proven cause. */
export function SuspectChip({ deploy }: { deploy: IncidentListItem['suspectDeploy'] }) {
  if (!deploy) return <span className="whitespace-nowrap text-xs text-slate-400">no recent deploy</span>;
  return (
    <span
      className={`${badge} whitespace-nowrap bg-amber-100 text-amber-800`}
      title={`${deploy.version} (${deploy.commitSha.slice(0, 7)}), the last deploy before the first alert`}
    >
      <span className="max-w-32 truncate">⚠ {deploy.version}</span>
      <span className="whitespace-pre"> · {deploy.minutesBeforeAlert} min before</span>
    </span>
  );
}
