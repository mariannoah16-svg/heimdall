import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api } from '../api';
import { errorMessage } from './ErrorState';

/** Demo mode only: creates a synthetic incident and opens it. */
export function SimulateButton() {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function simulate() {
    setPending(true);
    setError(null);
    try {
      await navigate(`/incidents/${await api.simulateIncident()}`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={simulate}
        disabled={pending}
        className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {pending ? 'Simulating…' : 'Simulate an incident'}
      </button>
      {error && (
        <p role="alert" className="basis-full text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
