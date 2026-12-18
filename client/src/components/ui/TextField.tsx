import {
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  useId,
  useState,
} from 'react';
import { Icon } from './Icon';

const CONTROL =
  'w-full rounded-lg border bg-bg-elevated text-sm text-text-primary placeholder:text-text-muted transition-colors hover:border-border-strong focus:border-accent-primary/60 focus:ring-3 focus:ring-accent-primary/15 focus:outline-none disabled:opacity-60';

interface ShellProps {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  action?: ReactNode;
  children: ReactNode;
}

function FieldShell({ id, label, hint, error, action, children }: ShellProps) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <label
          htmlFor={id}
          className="text-[13px] font-medium text-text-secondary"
        >
          {label}
        </label>
        {action}
      </div>
      {children}
      {error ? (
        <p
          id={`${id}-msg`}
          role="alert"
          className="mt-1.5 text-xs text-red-300"
        >
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1.5 text-xs text-text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

interface TextFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'id'
> {
  label: string;
  hint?: string;
  error?: string | null;
  action?: ReactNode;
}

export function TextField({
  label,
  hint,
  error,
  action,
  className = '',
  ...input
}: TextFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} action={action}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={`h-10 px-3 ${CONTROL} ${error ? 'border-danger/60' : 'border-border-subtle'} ${className}`}
        {...input}
      />
    </FieldShell>
  );
}

export function PasswordField({
  label,
  hint,
  error,
  action,
  className = '',
  ...input
}: TextFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} action={action}>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-msg` : undefined}
          className={`h-10 pr-10 pl-3 ${CONTROL} ${error ? 'border-danger/60' : 'border-border-subtle'} ${className}`}
          {...input}
        />
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-text-muted transition-colors hover:text-text-primary"
        >
          <Icon name={visible ? 'eyeOff' : 'eye'} size={16} />
        </button>
      </div>
    </FieldShell>
  );
}

interface TextAreaFieldProps extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  'id'
> {
  label: string;
  hint?: string;
  error?: string | null;
}

export function TextAreaField({
  label,
  hint,
  error,
  className = '',
  ...input
}: TextAreaFieldProps) {
  const id = useId();
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-msg` : undefined}
        className={`resize-none px-3 py-2.5 leading-relaxed ${CONTROL} ${error ? 'border-danger/60' : 'border-border-subtle'} ${className}`}
        {...input}
      />
    </FieldShell>
  );
}
