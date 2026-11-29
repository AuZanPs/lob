import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button } from '../components/Button';
import { Field, FormError, PasswordInput, fieldErrors } from '../components/Field';
import { CheckCircleIcon, MailIcon } from '../components/icons';
import { Title } from '../components/Title';
import { useToast } from '../components/Toast';
import { api, errorMessage } from '../lib/api';
import { safeNext, signIn, signUp, useSession } from '../lib/auth';

const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(60, 'Keep it under 60 characters'),
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters').max(128, 'Use at most 128 characters'),
});
const signInSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

type AuthFailure = { status?: number; code?: string; message?: string } | null | undefined;

/** Better Auth's error codes, in plain words. */
function authErrorText(error: AuthFailure, isUp: boolean): string {
  if (!error) return 'That did not work. Try again.';
  if (error.status === 429) return 'Too many tries in a short time. Wait a minute, then try again.';
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
    case 'INVALID_PASSWORD':
    case 'USER_NOT_FOUND':
      return 'That email and password do not match. Check both, or reset your password.';
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return 'An account with this email already exists. Sign in instead.';
    case 'PASSWORD_TOO_SHORT':
      return 'Use at least 8 characters for your password.';
    case 'PASSWORD_TOO_LONG':
      return 'Use at most 128 characters for your password.';
    case 'INVALID_EMAIL':
      return 'Enter a valid email.';
  }
  if (error.status === 0) return 'Could not reach Lob. Check your connection and try again.';
  return error.message || (isUp ? 'That did not work. Try another email.' : 'That did not work. Try again.');
}

export function AuthScreen({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: session } = useSession();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [verifyEmail, setVerifyEmail] = useState<string | null>(null);
  const isUp = mode === 'sign-up';
  const keepNext = params.get('next') ? `?next=${encodeURIComponent(next)}` : '';
  const otherHref = `${isUp ? '/sign-in' : '/sign-up'}${keepNext}`;
  const justReset = params.get('reset') === '1';

  // Switching between sign in and sign up keeps what was typed, not the errors.
  useEffect(() => {
    setErrors({});
    setFormError(null);
    setVerifyEmail(null);
  }, [mode]);

  if (session?.user && !pending) return <Navigate to={next} replace />;

  if (verifyEmail) {
    return <CheckEmail email={verifyEmail} next={next} onBack={() => setVerifyEmail(null)} />;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = isUp
      ? signUpSchema.safeParse({ name, email: email.trim(), password })
      : signInSchema.safeParse({ email: email.trim(), password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setPending(true);
    const address = email.trim();
    try {
      if (isUp) {
        const result = await signUp.email({ name: name.trim(), email: address, password, callbackURL: next });
        if (result.error) {
          setFormError(authErrorText(result.error, true));
          return;
        }
        // With email verification on, sign-up returns the user and no session.
        const data = result.data as { token?: string | null; user?: { emailVerified?: boolean } } | null;
        if (!data?.token && data?.user?.emailVerified === false) {
          setVerifyEmail(address);
          return;
        }
      } else {
        const result = await signIn.email({ email: address, password, callbackURL: next });
        if (result.error) {
          if (result.error.code === 'EMAIL_NOT_VERIFIED' || result.error.status === 403) {
            setVerifyEmail(address);
            return;
          }
          setFormError(authErrorText(result.error, false));
          return;
        }
      }
      await qc.invalidateQueries();
      navigate(next, { replace: true });
    } catch {
      setFormError('Could not reach Lob. Check your connection and try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth">
      <Title>{isUp ? 'Create your account · Lob' : 'Sign in · Lob'}</Title>
      <div className="auth__head">
        <h1 className="auth__title">{isUp ? 'Create your account' : 'Sign in to Lob'}</h1>
        <p className="muted">
          {isUp
            ? 'One account to book courts, join open matches and run a club.'
            : 'Book courts, pay your seat and see your games.'}
        </p>
      </div>
      {justReset && !isUp ? (
        <p className="banner banner--success" role="status">
          <CheckCircleIcon />
          <span className="banner__body">Your password is changed. Sign in with the new one.</span>
        </p>
      ) : null}
      <form className="form" onSubmit={onSubmit} noValidate>
        {formError ? <FormError>{formError}</FormError> : null}
        {isUp ? (
          <Field label="Name" error={errors.name}>
            {(p) => (
              <input
                {...p}
                className="input"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
          </Field>
        ) : null}
        <Field label="Email" error={errors.email}>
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
        <div className="grid gap-2">
          <Field label="Password" error={errors.password} hint={isUp ? 'At least 8 characters.' : undefined}>
            {(p) => (
              <PasswordInput
                {...p}
                autoComplete={isUp ? 'new-password' : 'current-password'}
                value={password}
                onChange={setPassword}
              />
            )}
          </Field>
          {!isUp ? (
            <Link
              to={`/forgot-password${email.trim() ? `?email=${encodeURIComponent(email.trim())}` : ''}`}
              className="inline-flex min-h-11 w-fit items-center text-sm font-medium text-muted underline underline-offset-4 hover:text-ink"
            >
              Forgot your password?
            </Link>
          ) : null}
        </div>
        <Button type="submit" variant="primary" size="lg" block pending={pending}>
          {isUp ? 'Create account' : 'Sign in'}
        </Button>
        {isUp ? (
          <p className="auth__fine">
            By creating an account you agree to the{' '}
            <Link to="/terms" className="text-link">
              Terms
            </Link>{' '}
            and the{' '}
            <Link to="/privacy" className="text-link">
              Privacy Policy
            </Link>
            .
          </p>
        ) : null}
      </form>
      <p className="auth__foot">
        <span>
          {isUp ? 'Already have an account? ' : 'New to Lob? '}
          <Link to={otherHref} className="text-link">
            {isUp ? 'Sign in' : 'Create an account'}
          </Link>
        </span>
      </p>
    </div>
  );
}

const RESEND_WAIT_S = 30;

/** After sign-up (or a sign-in before verifying): the link is in the inbox. */
export function CheckEmail({ email, next, onBack }: { email: string; next: string; onBack?: () => void }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [wait, setWait] = useState(RESEND_WAIT_S);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const id = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(id);
  }, [wait]);

  async function resend() {
    setError(null);
    setPending(true);
    try {
      await api('/api/auth/send-verification-email', { body: { email, callbackURL: next } });
      toast.show('We sent a new link.');
      setWait(RESEND_WAIT_S);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="auth">
      <Title>Check your email · Lob</Title>
      <span className="auth__mark" aria-hidden="true">
        <MailIcon size={24} />
      </span>
      <div className="auth__head">
        <h1 className="auth__title">Check your email</h1>
        <p className="muted">
          We sent a link to <strong className="text-ink">{email}</strong>. Open it to confirm your address,
          and you are in.
        </p>
      </div>
      {error ? <FormError>{error}</FormError> : null}
      <div className="grid gap-2">
        <Button
          variant="outline"
          size="lg"
          block
          pending={pending}
          disabled={wait > 0}
          onClick={() => void resend()}
        >
          {wait > 0 ? `Send a new link in ${wait}s` : 'Send a new link'}
        </Button>
        <p className="auth__fine">Nothing after a few minutes? Look in spam, or check the address.</p>
      </div>
      <p className="auth__foot">
        {onBack ? (
          <button type="button" className="text-link w-fit border-0 bg-transparent p-0 text-left" onClick={onBack}>
            Use another email
          </button>
        ) : (
          <Link to="/sign-up" className="text-link">
            Use another email
          </Link>
        )}
      </p>
    </div>
  );
}
