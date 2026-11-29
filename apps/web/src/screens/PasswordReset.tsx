import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button, ButtonLink } from '../components/Button';
import { Field, FormError, PasswordInput, fieldErrors } from '../components/Field';
import { AlertIcon, MailIcon } from '../components/icons';
import { Title } from '../components/Title';
import { useToast } from '../components/Toast';
import { api, errorMessage, isApiError } from '../lib/api';

const emailSchema = z.object({ email: z.email('Enter a valid email') });

export function ForgotPassword() {
  const [params] = useSearchParams();
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = emailSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setError(fieldErrors(parsed.error.issues).email ?? 'Enter a valid email');
      return;
    }
    setError(null);
    setPending(true);
    try {
      await api('/api/auth/request-password-reset', {
        body: { email: parsed.data.email, redirectTo: '/reset-password' },
      });
      setSentTo(parsed.data.email);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  if (sentTo) {
    return (
      <div className="auth">
        <Title>Check your email · Lob</Title>
        <span className="auth__mark" aria-hidden="true">
          <MailIcon size={24} />
        </span>
        <div className="auth__head">
          <h1 className="auth__title">Check your email</h1>
          <p className="muted">
            If <strong className="text-ink">{sentTo}</strong> has a Lob account, a link to choose a new
            password is on its way. It works for one hour.
          </p>
        </div>
        <div className="grid gap-2">
          <Button variant="outline" size="lg" block onClick={() => setSentTo(null)}>
            Use another email
          </Button>
          <p className="auth__fine">Nothing after a few minutes? Look in spam, then try once more.</p>
        </div>
        <p className="auth__foot">
          <Link to="/sign-in" className="text-link w-fit">
            Back to sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="auth">
      <Title>Reset your password · Lob</Title>
      <div className="auth__head">
        <h1 className="auth__title">Reset your password</h1>
        <p className="muted">Enter the email you signed up with and we will send you a link.</p>
      </div>
      <form className="form" onSubmit={onSubmit} noValidate>
        {formError ? <FormError>{formError}</FormError> : null}
        <Field label="Email" error={error}>
          {(p) => (
            <input
              {...p}
              className="input"
              type="email"
              autoComplete="email"
              autoCapitalize="none"
              inputMode="email"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block pending={pending}>
          Send reset link
        </Button>
      </form>
      <p className="auth__foot">
        <span>
          Remembered it?{' '}
          <Link to="/sign-in" className="text-link">
            Sign in
          </Link>
        </span>
      </p>
    </div>
  );
}

const resetSchema = z
  .object({
    password: z.string().min(8, 'Use at least 8 characters').max(128, 'Use at most 128 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: 'The two passwords do not match', path: ['confirm'] });

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const token = params.get('token');
  const linkError = params.get('error');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [pending, setPending] = useState(false);

  if (!token || linkError || expired) {
    return (
      <div className="auth">
        <Title>Link expired · Lob</Title>
        <span className="state__icon" aria-hidden="true">
          <AlertIcon />
        </span>
        <div className="auth__head">
          <h1 className="auth__title">This link no longer works</h1>
          <p className="muted">
            Reset links work once, for one hour. Ask for a new one and use the latest email.
          </p>
        </div>
        <ButtonLink to="/forgot-password" variant="primary" size="lg" block>
          Send a new link
        </ButtonLink>
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = resetSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setPending(true);
    try {
      await api('/api/auth/reset-password', { body: { newPassword: parsed.data.password, token } });
      toast.show('Password changed.');
      navigate('/sign-in?reset=1', { replace: true });
    } catch (err) {
      if (isApiError(err) && (err.code === 'INVALID_TOKEN' || err.status === 400)) {
        setExpired(true);
        return;
      }
      setFormError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth">
      <Title>Choose a new password · Lob</Title>
      <div className="auth__head">
        <h1 className="auth__title">Choose a new password</h1>
        <p className="muted">You will sign in with it from now on, on every device.</p>
      </div>
      <form className="form" onSubmit={onSubmit} noValidate>
        {formError ? <FormError>{formError}</FormError> : null}
        <Field label="New password" error={errors.password} hint="At least 8 characters.">
          {(p) => <PasswordInput {...p} autoComplete="new-password" value={password} onChange={setPassword} />}
        </Field>
        <Field label="Type it again" error={errors.confirm}>
          {(p) => <PasswordInput {...p} autoComplete="new-password" value={confirm} onChange={setConfirm} />}
        </Field>
        <Button type="submit" variant="primary" size="lg" block pending={pending}>
          Save new password
        </Button>
      </form>
    </div>
  );
}
