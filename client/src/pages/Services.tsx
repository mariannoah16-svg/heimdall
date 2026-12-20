import { useLoaderData, useRevalidator, type LoaderFunctionArgs } from 'react-router';
import { api } from '../api';
import { EmptyState } from '../components/EmptyState';
import { ServiceForm } from '../components/ServiceForm';
import { formatDateTime } from '../lib/time';

export function servicesLoader({ request }: LoaderFunctionArgs) {
  return api.listServices(request.signal);
}

export function Services() {
  const services = useLoaderData<typeof servicesLoader>();
  const revalidator = useRevalidator();

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <section>
        <h1 className="text-xl font-semibold">Services</h1>
        <p className="mt-1 text-sm text-slate-500">
          Alerts and deploys must name a registered service.
        </p>

        <div className="mt-4">
          {services.length === 0 ? (
            <EmptyState title="No services yet">Register one to start receiving alerts and deploys.</EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Name</th>
                    <th className="px-3 py-2">Owner team</th>
                    <th className="px-3 py-2">On-call</th>
                    <th className="px-3 py-2">Runbook</th>
                    <th className="px-3 py-2">Registered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {services.map((service) => (
                    <tr key={service._id}>
                      <td className="px-3 py-2 font-mono">{service.name}</td>
                      <td className="px-3 py-2">{service.ownerTeam}</td>
                      <td className="px-3 py-2">{service.onCall}</td>
                      <td className="px-3 py-2">
                        {service.runbookUrl ? (
                          <a
                            href={service.runbookUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-blue-700 underline"
                          >
                            Runbook
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-500">{formatDateTime(service.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <aside className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="mb-3 font-medium">Register a service</h2>
        <ServiceForm onCreated={() => revalidator.revalidate()} />
      </aside>
    </div>
  );
}
