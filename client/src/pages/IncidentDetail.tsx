import { useParams } from 'react-router';

export function IncidentDetail() {
  const { id } = useParams();
  return (
    <section>
      <h1 className="text-xl font-semibold">Incident</h1>
      <p className="mt-1 font-mono text-sm text-slate-500">{id}</p>
    </section>
  );
}
