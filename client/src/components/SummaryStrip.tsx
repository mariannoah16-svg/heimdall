import type { IncidentSummary } from '../types';

/** Figures for every open + acknowledged incident; they don't follow the board's filters. */
export function SummaryStrip({ summary }: { summary: IncidentSummary }) {
  const figures = [
    { label: 'Open critical', value: summary.openCritical, tone: 'text-red-700' },
    { label: 'Open warning', value: summary.openWarning, tone: 'text-amber-700' },
    { label: 'Acknowledged', value: summary.acknowledged, tone: 'text-slate-900' },
    { label: 'With a recent deploy', value: `${summary.openWithSuspectPct}%`, tone: 'text-slate-900' },
  ];

  return (
    <section aria-labelledby="summary-heading" className="mt-4 rounded-lg border border-slate-200 bg-white p-4">
      <h2 id="summary-heading" className="text-xs uppercase tracking-wide text-slate-500">
        All active incidents
      </h2>
      <dl className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {figures.map(({ label, value, tone }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm text-slate-600">{label}</dt>
            <dd className={`text-2xl font-semibold tabular-nums ${tone}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
