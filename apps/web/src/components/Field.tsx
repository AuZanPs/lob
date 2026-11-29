import { useId, useState, type ReactNode } from 'react';
import { groupDigits, parseDigits } from '../lib/format';
import { AlertIcon, EyeIcon, EyeOffIcon } from './icons';

/** A label, the control, a hint and an error, wired together by id. */
export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: (props: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: true;
  }) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  return (
    <div className={className ? `field ${className}` : 'field'}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="field__error">
          <AlertIcon size={16} className="mt-0.5 flex-none" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Rupiah, typed as digits and shown with dots: `350.000`. */
export function MoneyInput({
  value,
  onChange,
  ...rest
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <div className="money">
      <span className="money__prefix" aria-hidden="true">
        Rp
      </span>
      <input
        className="input"
        inputMode="numeric"
        autoComplete="off"
        value={groupDigits(value)}
        onChange={(e) => onChange(parseDigits(e.target.value))}
        {...rest}
      />
    </div>
  );
}

/** A checkbox drawn as a switch, with its label and optional detail. */
export function Switch({
  checked,
  onChange,
  label,
  detail,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  detail?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="switch">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch__text">
        {label}
        {detail ? <small>{detail}</small> : null}
      </span>
    </label>
  );
}

/** First message per field from a zod error. */
export function fieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '_');
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}

/** A password field with a show and hide button. */
export function PasswordInput({
  value,
  onChange,
  autoComplete,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="reveal">
      <input
        className="input"
        type={shown ? 'text' : 'password'}
        autoComplete={autoComplete}
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...rest}
      />
      <button
        type="button"
        className="reveal__toggle"
        aria-label={shown ? 'Hide password' : 'Show password'}
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
      </button>
    </div>
  );
}

/** The form-level error line, with its icon. */
export function FormError({ children }: { children: ReactNode }) {
  return (
    <p className="form-error" role="alert">
      <AlertIcon size={18} />
      <span>{children}</span>
    </p>
  );
}
