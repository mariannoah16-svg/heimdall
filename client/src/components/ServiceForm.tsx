import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { Service } from '../types';
import { errorMessage } from './ErrorState';
import { Field, inputClass } from './Field';

const empty = { name: '', ownerTeam: '', onCall: '', runbookUrl: '' };

export function ServiceForm({ onCreated }: { onCreated: (service: Service) => void }) {
  const [values, setValues] = useState(empty);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof typeof empty) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError(null);
    try {
      const service = await api.createService({
        name: values.name.trim(),
        ownerTeam: values.ownerTeam,
        onCall: values.onCall,
        runbookUrl: values.runbookUrl.trim() || undefined,
      });
      setValues(empty);
      onCreated(service);
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) {
        setFieldErrors(err.fieldErrors);
        setFormError(err.formErrors.join(' ') || null);
      } else {
        setFormError(errorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const text = (key: keyof typeof empty, label: string, opts: { hint?: string; placeholder?: string; type?: string } = {}) => (
    <Field label={label} hint={opts.hint} errors={fieldErrors[key]}>
      {(props) => (
        <input
          {...props}
          type={opts.type ?? 'text'}
          name={key}
          value={values[key]}
          placeholder={opts.placeholder}
          onChange={(e) => set(key)(e.target.value)}
          className={inputClass}
        />
      )}
    </Field>
  );

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Register a service" className="space-y-3">
      {text('name', 'Name', { hint: 'lowercase-kebab', placeholder: 'checkout-api' })}
      {text('ownerTeam', 'Owner team', { placeholder: 'Payments' })}
      {text('onCall', 'On-call', { placeholder: 'payments-oncall@example.com' })}
      {text('runbookUrl', 'Runbook URL', { hint: 'optional, http(s)', placeholder: 'https://…', type: 'url' })}
      {formError && (
        <p role="alert" className="text-sm text-red-700">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="rounded bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
      >
        {submitting ? 'Saving…' : 'Register service'}
      </button>
    </form>
  );
}
