import { SPORTS, SPORT_LABEL, courtSchema, formatIdr, type CourtDto, type Sport } from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Badge, Button, chip } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, MoneyInput, Switch, fieldErrors } from '../../components/Field';
import { AddIcon, EditIcon } from '../../components/icons';
import { EmptyState, ErrorState, PageSkeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage, isApiError } from '../../lib/api';
import { qk } from '../../lib/query';
import { adminPath, useAdmin } from './AdminLayout';
import { Title } from '../../components/Title';

export function Courts() {
  const { clubId, club } = useAdmin();
  const courts = useQuery({
    queryKey: qk.admin.courts(clubId),
    queryFn: () => api<CourtDto[]>(adminPath(clubId, '/courts')),
  });
  const [editing, setEditing] = useState<CourtDto | 'new' | null>(null);
  const limit = club.plan.courtLimit;
  const count = courts.data?.length ?? 0;

  return (
    <div className="grid gap-6">
      <Title>{`Courts · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Courts</h1>
          <p className="page-sub">
            {limit != null ? `${count} of ${limit} courts on your plan.` : `${count} courts.`} Players book
            active courts only.
          </p>
        </div>
        <Button variant="primary" shape="pill" onClick={() => setEditing('new')}>
          <AddIcon />
          Add court
        </Button>
      </div>
      {courts.isPending ? (
        <PageSkeleton rows={3} />
      ) : courts.isError ? (
        <ErrorState error={courts.error} onRetry={() => void courts.refetch()} />
      ) : courts.data.length === 0 ? (
        <EmptyState
          action={
            <Button variant="primary" shape="pill" onClick={() => setEditing('new')}>
              Add court
            </Button>
          }
        >
          No courts yet. Add one so players can book it.
        </EmptyState>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">Court</th>
                <th scope="col">Sport</th>
                <th scope="col">Setting</th>
                <th scope="col" className="num">
                  Base price
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...courts.data]
                .sort((a, b) => a.sort - b.sort)
                .map((c) => (
                  <tr key={c.id}>
                    <td className="font-semibold">{c.name}</td>
                    <td>{SPORT_LABEL[c.sport]}</td>
                    <td>{c.indoor ? 'Indoor' : 'Outdoor'}</td>
                    <td className="num">{formatIdr(c.basePricePerHour)} / hour</td>
                    <td>{c.active ? <Badge tone="success">Active</Badge> : <Badge>Hidden</Badge>}</td>
                    <td className="text-right">
                      <Button variant="ghost" size="sm" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                        <EditIcon />
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted text-sm">
        Prices by time of day live in <Link to={`/admin/${clubId}/pricing`} className="font-semibold underline underline-offset-4">Pricing</Link>.
      </p>
      {editing ? (
        <CourtDialog court={editing === 'new' ? null : editing} nextIndex={count + 1} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

function CourtDialog({ court, nextIndex, onClose }: { court: CourtDto | null; nextIndex: number; onClose: () => void }) {
  const { clubId, club } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const fallbackPrice = club.courts[0]?.basePricePerHour ?? 300_000;
  const [name, setName] = useState(court?.name ?? `Court ${nextIndex}`);
  const [sport, setSport] = useState<Sport>(court?.sport ?? club.courts[0]?.sport ?? 'padel');
  const [indoor, setIndoor] = useState(court?.indoor ?? true);
  const [price, setPrice] = useState<number | null>(court?.basePricePerHour ?? fallbackPrice);
  const [active, setActive] = useState(court?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) =>
      court
        ? api<CourtDto>(adminPath(clubId, `/courts/${encodeURIComponent(court.id)}`), { method: 'PATCH', body })
        : api<CourtDto>(adminPath(clubId, '/courts'), { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.admin.all(clubId) });
      void qc.invalidateQueries({ queryKey: qk.club(club.slug) });
      toast.show(court ? 'Court saved.' : 'Court added.');
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = courtSchema.safeParse({ name, sport, indoor, basePricePerHour: price ?? 0, active });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  const limitHit = save.isError && isApiError(save.error, 'plan_limit');

  return (
    <Dialog
      open
      onClose={onClose}
      title={court ? `Edit ${court.name}` : 'Add a court'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="court-form" variant="primary" pending={save.isPending}>
            {court ? 'Save court' : 'Add court'}
          </Button>
        </>
      }
    >
      <form id="court-form" className="form" onSubmit={onSubmit} noValidate>
        {limitHit ? (
          <p className="form-error" role="alert">
            Your plan has room for {club.plan.courtLimit ?? 'no more'} courts.{' '}
            <Link to={`/admin/${clubId}/billing`} className="font-semibold underline underline-offset-4" onClick={onClose}>
              Change plan in Billing
            </Link>{' '}
            to add more.
          </p>
        ) : save.isError ? (
          <p className="form-error" role="alert">
            {errorMessage(save.error)}
          </p>
        ) : null}
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <fieldset className="field">
          <legend className="field__label mb-1.5">Sport</legend>
          <div className="flex flex-wrap gap-2">
            {SPORTS.map((s) => (
              <button key={s} type="button" className={chip({ size: 'lg' })} aria-pressed={sport === s} onClick={() => setSport(s)}>
                {SPORT_LABEL[s]}
              </button>
            ))}
          </div>
        </fieldset>
        <Field label="Base price per hour" error={errors.basePricePerHour ? `Enter at least ${formatIdr(10_000)}.` : null}>
          {(p) => <MoneyInput {...p} value={price} onChange={setPrice} />}
        </Field>
        <div className="divided">
          <Switch checked={indoor} onChange={setIndoor} label="Indoor court" detail="Shown to players next to the court name." />
          <Switch checked={active} onChange={setActive} label="Open for booking" detail="Turn off to hide the court while it is out of use." />
        </div>
      </form>
    </Dialog>
  );
}
