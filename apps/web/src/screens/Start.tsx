import {
  SPORTS,
  SPORT_LABEL,
  createClubSchema,
  formatIdr,
  type MyClub,
  type Sport,
} from '@lob/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button, chip } from '../components/Button';
import { Field, MoneyInput, fieldErrors } from '../components/Field';
import { api, errorMessage } from '../lib/api';
import { qk } from '../lib/query';
import { Title } from '../components/Title';

export function Start() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [sports, setSports] = useState<Sport[]>(['padel']);
  const [courtCount, setCourtCount] = useState(2);
  const [price, setPrice] = useState<number | null>(350_000);
  const [whatsapp, setWhatsapp] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const create = useMutation({
    mutationFn: (body: unknown) => api<MyClub>('/api/clubs', { method: 'POST', body }),
    onSuccess: async (club) => {
      await qc.invalidateQueries({ queryKey: qk.myClubs });
      navigate(`/admin/${club.id}`);
    },
  });

  function toggleSport(s: Sport) {
    setSports((list) => (list.includes(s) ? list.filter((x) => x !== s) : [...list, s]));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = createClubSchema.safeParse({
      name,
      city,
      sports,
      courtCount,
      basePricePerHour: price ?? 0,
      whatsapp,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    create.mutate(parsed.data);
  }

  return (
    <div className="page page--form">
      <Title>Set up your club · Lob</Title>
      <div className="page-head pt-6">
        <p className="eyebrow">14-day trial, no card needed</p>
        <h1 className="page-title">Set up your club</h1>
        <p className="page-sub">
          Five details and your booking page is live. You can change all of it later in Settings.
        </p>
      </div>
      <form className="form" onSubmit={onSubmit} noValidate>
        {create.isError ? (
          <p className="form-error" role="alert">
            {errorMessage(create.error)}
          </p>
        ) : null}
        <Field label="Club name" error={errors.name}>
          {(p) => (
            <input
              {...p}
              className="input"
              autoComplete="organization"
              placeholder="Example: Kemang Padel Club"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label="City" error={errors.city}>
          {(p) => (
            <input
              {...p}
              className="input"
              autoComplete="address-level2"
              placeholder="Jakarta"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
          )}
        </Field>
        <fieldset className="field">
          <legend className="field__label mb-1.5">Sports</legend>
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((s) => (
              <button
                key={s}
                type="button"
                className={chip({ size: 'lg' })}
                aria-pressed={sports.includes(s)}
                onClick={() => toggleSport(s)}
              >
                {SPORT_LABEL[s]}
              </button>
            ))}
          </div>
          {errors.sports ? <p className="field__error">Pick at least one sport.</p> : null}
        </fieldset>
        <div className="form-row form-row--2">
          <Field label="Number of courts" error={errors.courtCount} hint="Up to 12. Add more later.">
            {(p) => (
              <input
                {...p}
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={12}
                value={courtCount}
                onChange={(e) => setCourtCount(Number(e.target.value))}
              />
            )}
          </Field>
          <Field
            label="Base price per hour"
            error={errors.basePricePerHour ? `Enter at least ${formatIdr(10_000)}.` : null}
            hint="Peak hours come later."
          >
            {(p) => <MoneyInput {...p} value={price} onChange={setPrice} />}
          </Field>
        </div>
        <Field
          label="WhatsApp number"
          error={errors.whatsapp}
          hint="Players see a button to message the club. Optional."
        >
          {(p) => (
            <input
              {...p}
              className="input"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0812-3456-7890"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" block pending={create.isPending}>
          Create club and start trial
        </Button>
      </form>
    </div>
  );
}
