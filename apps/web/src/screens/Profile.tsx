import { SPORTS, SPORT_LABEL, levelLabel, profileSchema, type Me, type Sport } from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Button, chip } from '../components/Button';
import { Field, fieldErrors } from '../components/Field';
import { useSignOut } from '../components/SiteHeader';
import { ErrorState, PageSkeleton } from '../components/States';
import { useToast } from '../components/Toast';
import { api, errorMessage } from '../lib/api';
import { LEVEL_OPTIONS } from '../lib/format';
import { qk } from '../lib/query';
import { Title } from '../components/Title';

export function Profile() {
  const me = useQuery({ queryKey: qk.me, queryFn: () => api<Me>('/api/me') });
  return (
    <div className="page page--form">
      <Title>Profile · Lob</Title>
      <div className="page-head pt-4">
        <h1 className="page-title">Profile and level</h1>
        <p className="page-sub">Clubs see your name and level on open matches you join.</p>
      </div>
      {me.isPending ? (
        <PageSkeleton rows={3} />
      ) : me.isError ? (
        <ErrorState error={me.error} onRetry={() => void me.refetch()} />
      ) : (
        <ProfileForm me={me.data} />
      )}
    </div>
  );
}

function ProfileForm({ me }: { me: Me }) {
  const qc = useQueryClient();
  const toast = useToast();
  const signOut = useSignOut();
  const [name, setName] = useState(me.name);
  const [phone, setPhone] = useState(me.phone ?? '');
  const [level, setLevel] = useState<number | null>(me.level);
  const [sport, setSport] = useState<Sport | null>(me.sport);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) => api<Me>('/api/me', { method: 'PATCH', body }),
    onSuccess: (next) => {
      qc.setQueryData(qk.me, next);
      void qc.invalidateQueries({ queryKey: ['club'] });
      toast.show('Profile saved.');
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = profileSchema.safeParse({
      name,
      phone,
      level: level ?? undefined,
      sport: sport ?? undefined,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <form className="form" onSubmit={onSubmit} noValidate>
      {save.isError ? (
        <p className="form-error" role="alert">
          {errorMessage(save.error)}
        </p>
      ) : null}
      <Field label="Name" error={errors.name}>
        {(p) => (
          <input {...p} className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        )}
      </Field>
      <Field label="Email">
        {(p) => <input {...p} className="input" value={me.email} disabled readOnly />}
      </Field>
      <Field label="Phone" error={errors.phone} hint="For the club, if they need to reach you about a game.">
        {(p) => (
          <input
            {...p}
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        )}
      </Field>
      <Field
        label="Level"
        error={errors.level}
        hint="The 1.0 to 7.0 scale padel players use: 1.0 is new to the game, 7.0 is professional."
      >
        {(p) => (
          <select
            {...p}
            className="select"
            value={level ?? ''}
            onChange={(e) => setLevel(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Not set</option>
            {LEVEL_OPTIONS.map((l) => (
              <option key={l} value={l}>
                {levelLabel(l)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset className="field">
        <legend className="field__label mb-1.5">Main sport</legend>
        <div className="flex flex-wrap gap-2">
          {SPORTS.map((s) => (
            <button
              key={s}
              type="button"
              className={chip({ size: 'lg' })}
              aria-pressed={sport === s}
              onClick={() => setSport(s)}
            >
              {SPORT_LABEL[s]}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="form-actions">
        <Button type="submit" variant="primary" size="lg" pending={save.isPending}>
          Save profile
        </Button>
        <Button variant="ghost" size="lg" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </form>
  );
}
