import {
  Link,
  useLoaderData,
  useRevalidator,
  useSearchParams,
  type LoaderFunctionArgs,
} from 'react-router';
import { api } from '../api';
import { DeployForm } from '../components/DeployForm';
import { EmptyState } from '../components/EmptyState';
import { inputClass } from '../components/Field';
import { formatDateTime, formatRelative } from '../lib/time';

export async function deploysLoader({ request }: LoaderFunctionArgs) {
  const service = new URL(request.url).searchParams.get('service') || undefined;
  const [deploys, services] = await Promise.all([
    api.listDeploys({ service }, request.signal),
    api.listServices(request.signal),
  ]);
  return { deploys, services, service };
}

export function Deploys() {
  const { deploys, services, service } = useLoaderData<typeof deploysLoader>();
  const [, setSearchParams] = useSearchParams();
  const revalidator = useRevalidator();

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <section>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Deploys</h1>
            <p className="mt-1 text-sm text-slate-500">Newest first, up to 100.</p>
          </div>
          <label className="text-sm">
            <span className="mr-2 text-slate-600">Service</span>
            <select
              value={service ?? ''}
              onChange={(e) => setSearchParams(e.target.value ? { service: e.target.value } : {})}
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
        </div>

        <div className="mt-4">
          {deploys.length === 0 ? (
            <EmptyState title={service ? `No deploys recorded for ${service}` : 'No deploys recorded yet'}>
              Record one with the form, or POST to <code>/api/deploys</code> from your pipeline.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Deployed</th>
                    <th className="px-3 py-2">Service</th>
                    <th className="px-3 py-2">Version</th>
                    <th className="px-3 py-2">Commit</th>
                    <th className="px-3 py-2">Author</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {deploys.map((d) => (
                    <tr key={d._id}>
                      <td className="px-3 py-2">
                        <span title={formatDateTime(d.deployedAt)}>{formatRelative(d.deployedAt)}</span>
                        <div className="text-xs text-slate-400">{formatDateTime(d.deployedAt)}</div>
                      </td>
                      <td className="px-3 py-2 font-mono">
                        <Link to={`?service=${encodeURIComponent(d.service)}`} className="hover:underline">
                          {d.service}
                        </Link>
                      </td>
                      <td className="px-3 py-2">{d.version}</td>
                      <td className="px-3 py-2 font-mono" title={d.commitSha}>
                        {d.commitSha.slice(0, 7)}
                      </td>
                      <td className="px-3 py-2">{d.author}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <aside className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-medium">Record a deploy</h2>
        {services.length === 0 ? (
          <p className="text-sm text-slate-500">
            Register a service first on the <Link to="/services" className="text-blue-700 underline">Services</Link> page.
          </p>
        ) : (
          <DeployForm services={services} defaultService={service} onCreated={() => revalidator.revalidate()} />
        )}
      </aside>
    </div>
  );
}
