import { TIME_ZONES, minutesLabel, updateClubSchema, type UpdateClubInput } from '@lob/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge, Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Dialog';
import { Field, Switch, fieldErrors } from '../../components/Field';
import { useToast } from '../../components/Toast';
import { api, errorMessage } from '../../lib/api';
import { TIME_OPTIONS } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, useAdmin, type AdminClub } from './AdminLayout';
import { Title } from '../../components/Title';

function useSaveSettings() {
  const { clubId, club } = useAdmin();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateClubInput) => api<AdminClub>(adminPath(clubId, '/settings'), { method: 'PATCH', body }),
    onSuccess: (next) => {
      void qc.invalidateQueries({ queryKey: [...qk.admin.all(clubId), 'overview'] });
      void qc.invalidateQueries({ queryKey: qk.club(club.slug) });
      if (next.slug !== club.slug) void qc.invalidateQueries({ queryKey: qk.club(next.slug) });
      void qc.invalidateQueries({ queryKey: qk.myClubs });
    },
  });
}

export function Settings() {
  const { club } = useAdmin();
  return (
    <div className="grid gap-8">
      <Title>{`Settings · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">What players see on your booking page, and how bookings behave.</p>
        </div>
      </div>
      <GeneralForm club={club} />
      <PaymentsCard club={club} />
    </div>
  );
}

function GeneralForm({ club }: { club: AdminClub }) {
  const toast = useToast();
  const save = useSaveSettings();
  const [form, setForm] = useState({
    name: club.name,
    city: club.city,
    address: club.address ?? '',
    about: club.about ?? '',
    whatsapp: club.whatsapp ?? '',
    utcOffsetMin: club.utcOffsetMin,
    openMin: club.openMin,
    closeMin: club.closeMin,
    holdMinutes: club.holdMinutes,
    cancelHours: club.cancelHours,
    bookingWindowDays: club.bookingWindowDays,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = updateClubSchema.safeParse(form);
    const errs = parsed.success ? {} : fieldErrors(parsed.error.issues);
    if (form.closeMin <= form.openMin) errs.closeMin = 'Closing must be after opening.';
    setErrors(errs);
    if (!parsed.success || Object.keys(errs).length) return;
    save.mutate(parsed.data, { onSuccess: () => toast.show('Settings saved.') });
  }

  return (
    <form className="settings-card" onSubmit={onSubmit} noValidate aria-labelledby="general-title">
      <h2 id="general-title" className="section-title">
        Club
      </h2>
      {save.isError ? (
        <p className="form-error" role="alert">
          {errorMessage(save.error)}
        </p>
      ) : null}
      <div className="form-row form-row--2">
        <Field label="Club name" error={errors.name}>
          {(p) => <input {...p} className="input" value={form.name} onChange={(e) => set('name', e.target.value)} />}
        </Field>
        <Field label="City" error={errors.city}>
          {(p) => <input {...p} className="input" value={form.city} onChange={(e) => set('city', e.target.value)} />}
        </Field>
      </div>
      <Field label="Address" error={errors.address}>
        {(p) => (
          <input {...p} className="input" autoComplete="street-address" value={form.address} onChange={(e) => set('address', e.target.value)} />
        )}
      </Field>
      <Field label="About" error={errors.about} hint="A line or two for the top of your booking page. Up to 600 characters.">
        {(p) => <textarea {...p} className="textarea" maxLength={600} value={form.about} onChange={(e) => set('about', e.target.value)} />}
      </Field>
      <div className="form-row form-row--2">
        <Field label="WhatsApp number" error={errors.whatsapp}>
          {(p) => (
            <input {...p} className="input" type="tel" inputMode="tel" value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} />
          )}
        </Field>
        <Field label="Time zone" error={errors.utcOffsetMin}>
          {(p) => (
            <select {...p} className="select" value={form.utcOffsetMin} onChange={(e) => set('utcOffsetMin', Number(e.target.value))}>
              {TIME_ZONES.map((z) => (
                <option key={z.offset} value={z.offset}>
                  {z.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="form-row form-row--2">
        <Field label="Opens" error={errors.openMin}>
          {(p) => (
            <select {...p} className="select" value={form.openMin} onChange={(e) => set('openMin', Number(e.target.value))}>
              {TIME_OPTIONS.slice(0, -1).map((m) => (
                <option key={m} value={m}>
                  {minutesLabel(m)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Closes" error={errors.closeMin}>
          {(p) => (
            <select {...p} className="select" value={form.closeMin} onChange={(e) => set('closeMin', Number(e.target.value))}>
              {TIME_OPTIONS.slice(1).map((m) => (
                <option key={m} value={m}>
                  {minutesLabel(m)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="form-row form-row--3">
        <Field label="Hold unpaid bookings" error={errors.holdMinutes} hint="Minutes, 5 to 60.">
          {(p) => (
            <input
              {...p}
              className="input"
              type="number"
              inputMode="numeric"
              min={5}
              max={60}
              value={form.holdMinutes}
              onChange={(e) => set('holdMinutes', Number(e.target.value))}
            />
          )}
        </Field>
        <Field label="Cancel up to" error={errors.cancelHours} hint="Hours before the game, 0 to 72.">
          {(p) => (
            <input
              {...p}
              className="input"
              type="number"
              inputMode="numeric"
              min={0}
              max={72}
              value={form.cancelHours}
              onChange={(e) => set('cancelHours', Number(e.target.value))}
            />
          )}
        </Field>
        <Field label="Booking window" error={errors.bookingWindowDays} hint="Days ahead players can book, 1 to 60.">
          {(p) => (
            <input
              {...p}
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={60}
              value={form.bookingWindowDays}
              onChange={(e) => set('bookingWindowDays', Number(e.target.value))}
            />
          )}
        </Field>
      </div>
      <div className="form-actions">
        <Button type="submit" variant="primary" pending={save.isPending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

function PaymentsCard({ club }: { club: AdminClub }) {
  const toast = useToast();
  const save = useSaveSettings();
  const [serverKey, setServerKey] = useState('');
  const [clientKey, setClientKey] = useState(club.midtransClientKey ?? '');
  const [production, setProduction] = useState(club.paymentsMode === 'production');
  const [error, setError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const configured = club.paymentsConfigured;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!configured && !serverKey.trim()) {
      setError('Enter your Midtrans server key.');
      return;
    }
    const body: UpdateClubInput = {
      midtransClientKey: clientKey.trim(),
      midtransProduction: production,
      ...(serverKey.trim() ? { midtransServerKey: serverKey.trim() } : {}),
    };
    save.mutate(body, {
      onSuccess: () => {
        setServerKey('');
        toast.show('Payment keys saved.');
      },
    });
  }

  const modeLabel = club.paymentsMode === 'production' ? 'Production' : club.paymentsMode === 'sandbox' ? 'Sandbox' : 'Test mode';

  return (
    <form className="settings-card" onSubmit={onSubmit} noValidate aria-labelledby="payments-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="payments-title" className="section-title">
          Payments
        </h2>
        {configured ? <Badge tone="success">Saved · {modeLabel}</Badge> : <Badge tone="warn">Test mode</Badge>}
      </div>
      <p className="muted text-sm">
        Players pay their shares and memberships into your own Midtrans account. Find both keys in the
        Midtrans dashboard under Settings, Access Keys. The server key is stored encrypted and never shown
        again.
      </p>
      {save.isError || error ? (
        <p className="form-error" role="alert">
          {error ?? errorMessage(save.error)}
        </p>
      ) : null}
      <Field
        label="Server key"
        hint={configured ? 'A key is saved. Enter a new one only to replace it.' : 'Starts with Mid-server- or SB-Mid-server-.'}
      >
        {(p) => (
          <input
            {...p}
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={configured ? '••••••••  Saved' : ''}
            value={serverKey}
            onChange={(e) => setServerKey(e.target.value)}
          />
        )}
      </Field>
      <Field label="Client key" hint="Starts with Mid-client- or SB-Mid-client-.">
        {(p) => (
          <input
            {...p}
            className="input"
            autoComplete="off"
            spellCheck={false}
            value={clientKey}
            onChange={(e) => setClientKey(e.target.value)}
          />
        )}
      </Field>
      <Switch
        checked={production}
        onChange={setProduction}
        label="Production keys"
        detail="Turn on for live keys that take real money. Leave off for Midtrans sandbox keys."
      />
      <div className="form-actions">
        <Button type="submit" variant="primary" pending={save.isPending}>
          Save payment keys
        </Button>
        {configured ? (
          <Button variant="ghost" onClick={() => setConfirmRemove(true)}>
            Remove keys
          </Button>
        ) : null}
      </div>
      <ConfirmDialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        onConfirm={() =>
          save.mutate(
            { midtransServerKey: '', midtransClientKey: '' },
            {
              onSuccess: () => {
                setConfirmRemove(false);
                setClientKey('');
                toast.show('Payment keys removed.');
              },
            },
          )
        }
        title="Remove your Midtrans keys?"
        description="Payments go back to test mode, and players cannot pay real money until you add keys again."
        confirmLabel="Remove keys"
        pending={save.isPending}
      />
    </form>
  );
}
