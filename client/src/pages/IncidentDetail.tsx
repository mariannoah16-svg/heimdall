import { Link, useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router';
import { api } from '../api';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import { StatusActions } from '../components/StatusActions';
import { formatDateTime, formatMinutesBefore, formatRelative } from '../lib/time';
import type { IncidentDetail as Detail, SuspectDeploy, TimelineEntry } from '../types';

export function incidentLoader({ params, request }: LoaderFunctionArgs) {
  return api.getIncident(params.id ?? '', request.signal);
}

export function IncidentDetail() {
  const { incident, service, suspectDeploys } = useLoaderData<typeof incidentLoader>();
  const revalidator = useRevalidator();

  return (
    <div className="space-y-6">
      <Link to="/" className="text-sm text-blue-700 hover:underline">
        ← Incidents
      </Link>

      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <SeverityBadge severity={incident.severity} />
          <StatusBadge status={incident.status} />
          <span className="font-mono text-sm text-slate-500">{incident.service}</span>
        </div>
        <h1 className="text-2xl font-semibold">{incident.title}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600">
          <div>
            <dt className="inline text-slate-400">Alert </dt>
            <dd className="inline font-mono">{incident.alertname}</dd>
          </div>
          <div>
            <dt className="inline text-slate-400">First seen </dt>
            <dd className="inline">{formatDateTime(incident.firstSeenAt)}</dd>
          </div>
          <div>
            <dt className="inline text-slate-400">Last seen </dt>
            <dd className="inline" title={formatDateTime(incident.lastSeenAt)}>
              {formatRelative(incident.lastSeenAt)}
            </dd>
          </div>
          <div>
            <dt className="inline text-slate-400">Occurrences </dt>
            <dd className="inline tabular-nums">{incident.occurrences}</dd>
          </div>
        </dl>
        {Object.keys(incident.labels ?? {}).length > 0 && (
          <ul aria-label="Labels" className="flex flex-wrap gap-1.5">
            {Object.entries(incident.labels).map(([key, value]) => (
              <li key={key} className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                {key}={value}
              </li>
            ))}
          </ul>
        )}
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <WhatChanged service={incident.service} suspects={suspectDeploys} />
          <Timeline entries={incident.timeline} />
        </div>

        <aside className="space-y-6">
          <section aria-labelledby="actions-heading" className="rounded-lg border border-slate-200 bg-white p-4">
            <h2 id="actions-heading" className="mb-3 font-medium">
              Actions
            </h2>
            <StatusActions incident={incident} onChanged={() => revalidator.revalidate()} />
          </section>
          <ServicePanel service={service} />
        </aside>
      </div>
    </div>
  );
}

function WhatChanged({ service, suspects }: { service: string; suspects: SuspectDeploy[] }) {
  return (
    <section aria-labelledby="what-changed-heading" className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 id="what-changed-heading" className="text-lg font-semibold">
        What changed?
      </h2>
      <p className="mt-1 text-sm text-slate-500">
        Deploys to <span className="font-mono">{service}</span> in the 30 minutes before the first alert. A lead
        to check first, not a proven cause.
      </p>

      {suspects.length === 0 ? (
        <p className="mt-4 rounded border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
          No deploys to <span className="font-mono">{service}</span> in the 30 minutes before the first alert.
        </p>
      ) : (
        <ol className="mt-4 divide-y divide-slate-100">
          {suspects.map((deploy) => (
            <li key={deploy._id} className="flex flex-wrap items-baseline justify-between gap-2 py-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{deploy.version}</span>
                  <span className="font-mono text-xs text-slate-500" title={deploy.commitSha}>
                    {deploy.commitSha.slice(0, 7)}
                  </span>
                  {deploy.isMostRecent && (
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                      most recent change
                    </span>
                  )}
                </div>
                <div className="text-sm text-slate-500">by {deploy.author}</div>
              </div>
              <div className="text-right text-sm">
                <div>{formatMinutesBefore(deploy.minutesBeforeAlert)}</div>
                <div className="text-xs text-slate-400">{formatDateTime(deploy.deployedAt)}</div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const timelineDot: Record<TimelineEntry['type'], string> = {
  alert: 'bg-red-500',
  status: 'bg-slate-700',
  note: 'bg-sky-500',
};

function Timeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <section aria-labelledby="timeline-heading" className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 id="timeline-heading" className="font-medium">
        Timeline
      </h2>
      <ol className="mt-3 space-y-3">
        {entries.map((entry, index) => (
          <li key={`${entry.at}-${index}`} className="flex gap-3 text-sm">
            <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${timelineDot[entry.type]}`} />
            <div>
              <div className={entry.type === 'note' ? 'italic text-slate-700' : 'text-slate-900'}>{entry.message}</div>
              <div className="text-xs text-slate-400">{formatDateTime(entry.at)}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function ServicePanel({ service }: { service: Detail['service'] }) {
  return (
    <section aria-labelledby="service-heading" className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <h2 id="service-heading" className="mb-2 font-medium">
        Service
      </h2>
      {service ? (
        <dl className="space-y-1">
          <div>
            <dt className="inline text-slate-400">Owner </dt>
            <dd className="inline">{service.ownerTeam}</dd>
          </div>
          <div>
            <dt className="inline text-slate-400">On-call </dt>
            <dd className="inline">{service.onCall}</dd>
          </div>
          {service.runbookUrl && (
            <div>
              <a href={service.runbookUrl} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">
                Open runbook
              </a>
            </div>
          )}
        </dl>
      ) : (
        <p className="text-slate-500">This service is no longer registered.</p>
      )}
    </section>
  );
}
