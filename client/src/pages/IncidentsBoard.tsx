import {
  Link,
  useLoaderData,
  useNavigation,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
} from 'react-router';
import { api } from '../api';
import { SeverityBadge, StatusBadge, SuspectChip } from '../components/Badges';
import { EmptyState } from '../components/EmptyState';
import { inputClass } from '../components/Field';
import { SimulateButton } from '../components/SimulateButton';
import { SummaryStrip } from '../components/SummaryStrip';
import { formatDateTime, formatRelative } from '../lib/time';
import type { IncidentStatus } from '../types';

/** Board status filters, keyed by the ?status URL value. No param means the default. */
const STATUS_FILTERS = {
  active: { label: 'Open + acknowledged', statuses: ['open', 'acknowledged'] as IncidentStatus[], empty: 'No open or acknowledged incidents — quiet day.' },
  all: { label: 'All', statuses: undefined, empty: 'No incidents recorded yet.' },
  resolved: { label: 'Resolved', statuses: ['resolved'] as IncidentStatus[], empty: 'No resolved incidents.' },
} as const;
type FilterKey = keyof typeof STATUS_FILTERS;

function filterFrom(params: URLSearchParams): FilterKey {
  const value = params.get('status');
  return value === 'all' || value === 'resolved' ? value : 'active';
}

export async function incidentsLoader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams;
  const filter = filterFrom(params);
  const service = params.get('service') || undefined;
  const [{ incidents, summary }, services, health] = await Promise.all([
    api.listIncidents({ status: STATUS_FILTERS[filter].statuses, service }, request.signal),
    api.listServices(request.signal),
    // Only decides whether to show the demo button, so it must not break the board.
    api.getHealth(request.signal).catch(() => null),
  ]);
  const demoMode = health?.demoMode ?? false;
  return { incidents, summary, services, demoMode, filter, service, loadedAt: new Date().toISOString() };
}

export function IncidentsBoard() {
  const { incidents, summary, services, demoMode, filter, service, loadedAt } =
    useLoaderData<typeof incidentsLoader>();
  const [searchParams, setSearchParams] = useSearchParams();
  const revalidator = useRevalidator();
  const navigation = useNavigation();
  const busy = revalidator.state === 'loading' || navigation.state === 'loading';

  function setParam(key: 'status' | 'service', value: string | undefined) {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  }

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Incidents</h1>
          <p className="mt-1 text-sm text-slate-500">
            Most recently seen first. Updated {formatDateTime(loadedAt)}.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3 text-sm">
          <label>
            <span className="mr-2 text-slate-600">Status</span>
            <select
              value={filter}
              onChange={(e) => setParam('status', e.target.value === 'active' ? undefined : e.target.value)}
              className={`${inputClass} inline-block w-auto`}
            >
              {(Object.keys(STATUS_FILTERS) as FilterKey[]).map((key) => (
                <option key={key} value={key}>
                  {STATUS_FILTERS[key].label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mr-2 text-slate-600">Service</span>
            <select
              value={service ?? ''}
              onChange={(e) => setParam('service', e.target.value || undefined)}
              className={`${inputClass} inline-block w-auto`}
            >
              <option value="">All services</option>
              {services.map((s) => (
                <option key={s._id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={() => revalidator.revalidate()}
            disabled={busy}
            className="rounded border border-slate-300 bg-white px-3 py-1.5 hover:bg-slate-50 disabled:opacity-50"
          >
            {revalidator.state === 'loading' ? 'Refreshing…' : 'Refresh'}
          </button>
          {demoMode && <SimulateButton />}
        </div>
      </div>

      <SummaryStrip summary={summary} />

      <div className={`mt-4 transition-opacity ${busy ? 'opacity-60' : ''}`} aria-busy={busy}>
        {incidents.length === 0 ? (
          <EmptyState title={STATUS_FILTERS[filter].empty}>
            {service ? `Filtered to ${service}.` : 'Alerts POSTed to /api/alerts show up here.'}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2">Incident</th>
                  <th className="px-3 py-2">What changed?</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Occurrences</th>
                  <th className="px-3 py-2">First seen</th>
                  <th className="px-3 py-2">Last seen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidents.map((incident) => (
                  <tr key={incident._id} className="hover:bg-slate-50">
                    <td className="px-3 py-2">
                      <SeverityBadge severity={incident.severity} />
                    </td>
                    <td className="px-3 py-2">
                      <Link to={`/incidents/${incident._id}`} className="font-medium text-slate-900 hover:underline">
                        {incident.title}
                      </Link>
                      {incident.title !== incident.alertname && (
                        <div className="font-mono text-xs text-slate-400">{incident.alertname}</div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <SuspectChip deploy={incident.suspectDeploy} />
                    </td>
                    <td className="px-3 py-2 font-mono">{incident.service}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={incident.status} />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{incident.occurrences}</td>
                    <td className="px-3 py-2 text-slate-600" title={formatDateTime(incident.firstSeenAt)}>
                      {formatRelative(incident.firstSeenAt)}
                    </td>
                    <td className="px-3 py-2 text-slate-600" title={formatDateTime(incident.lastSeenAt)}>
                      {formatRelative(incident.lastSeenAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
