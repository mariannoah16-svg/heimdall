import { useState } from 'react';
import { api, ApiError } from '../api';
import { formatDateTime } from '../lib/time';
import type { Incident, IncidentStatus } from '../types';
import { errorMessage } from './ErrorState';
import { inputClass } from './Field';

const ACTIONS: Record<IncidentStatus, { status: IncidentStatus; label: string }[]> = {
  open: [
    { status: 'acknowledged', label: 'Acknowledge' },
    { status: 'resolved', label: 'Resolve' },
  ],
  acknowledged: [{ status: 'resolved', label: 'Resolve' }],
  resolved: [],
};

/** Acknowledge/Resolve with an optional note. Shows only the moves the API allows from the current status. */
export function StatusActions({ incident, onChanged }: { incident: Incident; onChanged: () => void }) {
  const [note, setNote] = useState('');
  const [pending, setPending] = useState<IncidentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const actions = ACTIONS[incident.status];

  if (actions.length === 0) {
    return (
      <p className="text-sm text-slate-600">
        Resolved{incident.resolvedAt ? ` ${formatDateTime(incident.resolvedAt)}` : ''}. A new alert with the same
        name will open a new incident.
      </p>
    );
  }

  async function change(status: IncidentStatus) {
    setPending(status);
    setError(null);
    try {
      await api.updateIncidentStatus(incident._id, { status, note: note.trim() || undefined });
      setNote('');
      onChanged();
    } catch (err) {
      setError(
        err instanceof ApiError && err.code === 'INVALID_TRANSITION'
          ? `${err.message}. Someone else may have changed it; the page has been refreshed.`
          : errorMessage(err),
      );
      // Pick up whatever the current status is now.
      if (err instanceof ApiError && err.status === 409) onChanged();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-2">
      <label className="block text-sm">
        <span className="font-medium text-slate-700">Note</span>
        <span className="ml-1 text-slate-400">optional, added to the timeline</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          maxLength={1000}
          className={`${inputClass} mt-1`}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        {actions.map((action) => (
          <button
            key={action.status}
            type="button"
            disabled={pending !== null}
            onClick={() => change(action.status)}
            className={`rounded px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
              action.status === 'resolved'
                ? 'bg-emerald-700 text-white hover:bg-emerald-600'
                : 'bg-amber-500 text-white hover:bg-amber-400'
            }`}
          >
            {pending === action.status ? 'Saving…' : action.label}
          </button>
        ))}
      </div>
    </div>
  );
}
