import { useId, type ReactNode } from 'react';

/** Messages for one form field, linked to its input with aria-describedby. */
export function FieldError({ id, messages }: { id: string; messages?: string[] }) {
  if (!messages?.length) return null;
  return (
    <p id={id} className="mt-1 text-xs text-red-700">
      {messages.join(' ')}
    </p>
  );
}

/**
 * Label + control + field errors. `children` gets the props the control needs:
 * id, aria-invalid and aria-describedby.
 */
export function Field({
  label,
  hint,
  errors,
  children,
}: {
  label: string;
  hint?: string;
  errors?: string[];
  children: (props: {
    id: string;
    'aria-invalid': boolean;
    'aria-describedby': string | undefined;
  }) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  const hasErrors = Boolean(errors?.length);

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
        {hint && <span className="ml-1 font-normal text-slate-400">{hint}</span>}
      </label>
      <div className="mt-1">
        {children({
          id,
          'aria-invalid': hasErrors,
          'aria-describedby': hasErrors ? errorId : undefined,
        })}
      </div>
      <FieldError id={errorId} messages={errors} />
    </div>
  );
}

export const inputClass =
  'block w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-sm shadow-sm ' +
  'focus:border-slate-500 focus:outline-none aria-[invalid=true]:border-red-500';
