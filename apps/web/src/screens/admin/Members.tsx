import { formatIdr, membershipPlanSchema, type MemberRow, type MembershipPlanDto } from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Badge, Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Field, MoneyInput, Switch, fieldErrors } from '../../components/Field';
import { AddIcon, EditIcon } from '../../components/icons';
import { EmptyState, ErrorState, PageSkeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage } from '../../lib/api';
import { stampDate } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, useAdmin } from './AdminLayout';
import { Title } from '../../components/Title';

export function Members() {
  const { clubId, club } = useAdmin();
  const plans = useQuery({
    queryKey: qk.admin.plans(clubId),
    queryFn: () => api<MembershipPlanDto[]>(adminPath(clubId, '/membership-plans')),
  });
  const members = useQuery({
    queryKey: qk.admin.members(clubId),
    queryFn: () => api<MemberRow[]>(adminPath(clubId, '/members')),
  });
  const [editing, setEditing] = useState<MembershipPlanDto | 'new' | null>(null);

  return (
    <div className="grid gap-8">
      <Title>{`Members · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Members</h1>
          <p className="page-sub">
            Monthly memberships take a percentage off every booking and can open the calendar further
            ahead. Players buy them on your booking page.
          </p>
        </div>
        <Button variant="primary" shape="pill" onClick={() => setEditing('new')}>
          <AddIcon />
          New plan
        </Button>
      </div>

      <section className="grid gap-3" aria-labelledby="plans-title">
        <h2 id="plans-title" className="section-title">
          Plans
        </h2>
        {plans.isPending ? (
          <PageSkeleton rows={2} />
        ) : plans.isError ? (
          <ErrorState error={plans.error} onRetry={() => void plans.refetch()} />
        ) : plans.data.length === 0 ? (
          <EmptyState
            action={
              <Button variant="primary" shape="pill" onClick={() => setEditing('new')}>
                Create a plan
              </Button>
            }
          >
            No membership plans yet. A plan with 10% off is a simple start.
          </EmptyState>
        ) : (
          <ul className="list-rows">
            {plans.data.map((p) => (
              <li key={p.id}>
                <span className="grid min-w-0 gap-0.5">
                  <span className="flex flex-wrap items-center gap-2 font-semibold">
                    {p.name}
                    {p.active ? null : <Badge>Hidden</Badge>}
                  </span>
                  <span className="text-sm text-muted">
                    {formatIdr(p.priceIdr)} a month · {p.discountPct}% off · books {p.bookingWindowDays} days ahead
                  </span>
                </span>
                <Button variant="ghost" size="sm" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                  <EditIcon />
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="grid gap-3" aria-labelledby="members-title">
        <h2 id="members-title" className="section-title">
          Members
        </h2>
        {members.isPending ? (
          <PageSkeleton rows={2} />
        ) : members.isError ? (
          <ErrorState error={members.error} onRetry={() => void members.refetch()} />
        ) : members.data.length === 0 ? (
          <EmptyState>No members yet. They appear here once they pay for a plan on your booking page.</EmptyState>
        ) : (
          <div className="card table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Email</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Status</th>
                  <th scope="col">Ends</th>
                </tr>
              </thead>
              <tbody>
                {members.data.map((m) => (
                  <tr key={m.id}>
                    <td className="font-semibold">{m.name}</td>
                    <td className="text-muted">{m.email}</td>
                    <td>{m.planName}</td>
                    <td>
                      {m.status === 'active' ? (
                        <Badge tone="success">Active</Badge>
                      ) : m.status === 'pending' ? (
                        <Badge tone="warn">Waiting for payment</Badge>
                      ) : (
                        <Badge>Expired</Badge>
                      )}
                    </td>
                    <td className="tabular whitespace-nowrap">{m.endsAt ? stampDate(m.endsAt, club.utcOffsetMin) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing ? <PlanDialog plan={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function PlanDialog({ plan, onClose }: { plan: MembershipPlanDto | null; onClose: () => void }) {
  const { clubId, club } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const [name, setName] = useState(plan?.name ?? 'Member');
  const [price, setPrice] = useState<number | null>(plan?.priceIdr ?? 250_000);
  const [discount, setDiscount] = useState(plan?.discountPct ?? 10);
  const [windowDays, setWindowDays] = useState(plan?.bookingWindowDays ?? Math.min(60, club.bookingWindowDays + 7));
  const [active, setActive] = useState(plan?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) =>
      plan
        ? api<MembershipPlanDto>(adminPath(clubId, `/membership-plans/${encodeURIComponent(plan.id)}`), { method: 'PATCH', body })
        : api<MembershipPlanDto>(adminPath(clubId, '/membership-plans'), { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.admin.plans(clubId) });
      void qc.invalidateQueries({ queryKey: qk.club(club.slug) });
      toast.show(plan ? 'Plan saved.' : 'Plan created.');
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = membershipPlanSchema.safeParse({
      name,
      priceIdr: price ?? 0,
      discountPct: discount,
      bookingWindowDays: windowDays,
      active,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={plan ? `Edit ${plan.name}` : 'New membership plan'}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="plan-form" variant="primary" pending={save.isPending}>
            {plan ? 'Save plan' : 'Create plan'}
          </Button>
        </>
      }
    >
      <form id="plan-form" className="form" onSubmit={onSubmit} noValidate>
        {save.isError ? (
          <p className="form-error" role="alert">
            {errorMessage(save.error)}
          </p>
        ) : null}
        <Field label="Name" error={errors.name}>
          {(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Price per month" error={errors.priceIdr ? `Enter at least ${formatIdr(10_000)}.` : null}>
          {(p) => <MoneyInput {...p} value={price} onChange={setPrice} />}
        </Field>
        <div className="form-row form-row--2">
          <Field label="Discount on bookings" error={errors.discountPct} hint="Percent off, 0 to 100.">
            {(p) => (
              <input
                {...p}
                className="input"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
            )}
          </Field>
          <Field
            label="Booking window"
            error={errors.bookingWindowDays}
            hint={`Days ahead. Everyone else: ${club.bookingWindowDays}.`}
          >
            {(p) => (
              <input
                {...p}
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={60}
                value={windowDays}
                onChange={(e) => setWindowDays(Number(e.target.value))}
              />
            )}
          </Field>
        </div>
        <Switch checked={active} onChange={setActive} label="On sale" detail="Hidden plans keep their current members." />
      </form>
    </Dialog>
  );
}
