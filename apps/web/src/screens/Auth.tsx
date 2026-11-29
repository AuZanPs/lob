import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';
import { Button } from '../components/Button';
import { Field, fieldErrors } from '../components/Field';
import { safeNext, signIn, signUp, useSession } from '../lib/auth';
import { Title } from '../components/Title';

const signUpSchema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(60),
  email: z.email('Enter a valid email'),
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});
const signInSchema = z.object({
  email: z.email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
});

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
  const isUp = mode === 'sign-up';
  const otherHref = `${isUp ? '/sign-in' : '/sign-up'}${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`;

  if (session?.user && !pending) return <Navigate to={next} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = isUp
      ? signUpSchema.safeParse({ name, email, password })
      : signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setPending(true);
    const result = isUp
      ? await signUp.email({ name: name.trim(), email: email.trim(), password })
      : await signIn.email({ email: email.trim(), password });
    if (result.error) {
      setPending(false);
      setFormError(
        result.error.message ||
          (isUp ? 'That did not work. Try another email.' : 'That email and password do not match.'),
      );
      return;
    }
    await qc.invalidateQueries();
    navigate(next, { replace: true });
  }

  return (
    <div className="auth">
      <Title>{isUp ? 'Create your account · Lob' : 'Sign in · Lob'}</Title>
      <div className="grid gap-2">
        <h1 className="auth__title">{isUp ? 'Create your account' : 'Sign in to Lob'}</h1>
        <p className="muted">
          {isUp
            ? 'One account to book courts, join matches and run a club.'
            : 'Book courts, pay your share and see your games.'}
        </p>
      </div>
      <form className="form" onSubmit={onSubmit} noValidate>
        {formError ? (
          <p className="form-error" role="alert">
            {formError}
          </p>
        ) : null}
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
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password" error={errors.password} hint={isUp ? 'At least 8 characters.' : undefined}>
          {(p) => (
            <input
              {...p}
              className="input"
              type="password"
              autoComplete={isUp ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block pending={pending}>
          {isUp ? 'Create account' : 'Sign in'}
        </Button>
      </form>
      <p className="muted text-sm">
        {isUp ? 'Already have an account? ' : 'New to Lob? '}
        <Link to={otherHref} className="font-semibold text-ink underline underline-offset-4">
          {isUp ? 'Sign in' : 'Create an account'}
        </Link>
      </p>
    </div>
  );
}
