import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { localInputToIso } from '../lib/time';
import type { Deploy, Service } from '../types';
import { errorMessage } from './ErrorState';
import { Field, inputClass } from './Field';

type Values = { service: string; version: string; commitSha: string; author: string; deployedAt: string };

export function DeployForm({
  services,
  defaultService = '',
  onCreated,
}: {
  services: Service[];
  defaultService?: string;
  onCreated: (deploy: Deploy) => void;
}) {
  const initial: Values = { service: defaultService, version: '', commitSha: '', author: '', deployedAt: '' };
  const [values, setValues] = useState<Values>(initial);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key: keyof Values) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError(null);
    try {
      const deploy = await api.createDeploy({
        service: values.service,
        version: values.version,
        commitSha: values.commitSha.trim(),
        author: values.author,
        // Entered in local time, sent as UTC. Empty means "now" (server default).
        deployedAt: localInputToIso(values.deployedAt),
      });
      setValues({ ...initial, service: values.service });
      onCreated(deploy);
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

  const text = (key: keyof Values, label: string, placeholder?: string) => (
    <Field label={label} errors={fieldErrors[key]}>
      {(props) => (
        <input
          {...props}
          name={key}
          value={values[key]}
          placeholder={placeholder}
          onChange={(e) => set(key)(e.target.value)}
          className={inputClass}
        />
      )}
    </Field>
  );

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Record a deploy" className="space-y-3">
      <Field label="Service" errors={fieldErrors.service}>
        {(props) => (
          <select
            {...props}
            name="service"
            value={values.service}
            onChange={(e) => set('service')(e.target.value)}
            className={inputClass}
          >
            <option value="">Select a service…</option>
            {services.map((s) => (
              <option key={s._id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      {text('version', 'Version', 'v1.42.0')}
      {text('commitSha', 'Commit SHA', 'c47a09e')}
      {text('author', 'Author', 'priya')}
      <Field label="Deployed at" hint="optional, your local time; empty = now" errors={fieldErrors.deployedAt}>
        {(props) => (
          <input
            {...props}
            type="datetime-local"
            name="deployedAt"
            value={values.deployedAt}
            onChange={(e) => set('deployedAt')(e.target.value)}
            className={inputClass}
          />
        )}
      </Field>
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
        {submitting ? 'Saving…' : 'Record deploy'}
      </button>
    </form>
  );
}
