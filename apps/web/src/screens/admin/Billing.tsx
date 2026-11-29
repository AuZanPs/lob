import { PLANS, formatIdr, type BillingOrderDto, type ClubPlanState, type PaymentStart, type PlanId } from '@lob/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button } from '../../components/Button';
import { PeriodToggle, PlanCards, type Months } from '../../components/PlanCards';
import { EmptyState, ErrorState, PageSkeleton } from '../../components/States';
import { api, errorMessage } from '../../lib/api';
import { stampDate } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, useAdmin } from './AdminLayout';
import { Title } from '../../components/Title';

const DAY = 86_400_000;

export function Billing() {
  const { clubId, club } = useAdmin();
  const billing = useQuery({
    queryKey: qk.admin.billing(clubId),
    queryFn: () => api<{ plan: ClubPlanState; orders: BillingOrderDto[] }>(adminPath(clubId, '/billing')),
  });
  const [months, setMonths] = useState<Months>(1);
  const [choosing, setChoosing] = useState<PlanId | null>(null);
  const checkout = useMutation({
    mutationFn: (plan: PlanId) =>
      api<PaymentStart>(adminPath(clubId, '/billing/checkout'), { method: 'POST', body: { plan, months } }),
    onSuccess: (p) => window.location.assign(p.redirectUrl),
    onError: () => setChoosing(null),
  });

  const plan = billing.data?.plan ?? club.plan;
  const daysLeft = Math.max(0, Math.ceil((plan.activeUntil - Date.now()) / DAY));
  const planName = plan.plan === 'trial' ? 'Free trial' : PLANS[plan.plan].name;

  return (
    <div className="grid gap-8">
      <Title>{`Billing · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Billing</h1>
          <p className="page-sub">One flat price for Lob, paid in rupiah. No commission on your bookings.</p>
        </div>
      </div>

      <section className="settings-card" aria-labelledby="current-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="current-title" className="section-title">
            {planName}
          </h2>
          {plan.active ? <Badge tone="success">Active</Badge> : <Badge tone="warn">Ended</Badge>}
        </div>
        <p className="muted">
          {plan.active
            ? `${plan.plan === 'trial' ? 'Trial ends' : 'Paid until'} ${stampDate(plan.activeUntil, club.utcOffsetMin)}, ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} from now.`
            : `Ended ${stampDate(plan.activeUntil, club.utcOffsetMin)}. Your booking page shows, but takes no bookings until you pick a plan.`}{' '}
          {plan.courtLimit != null ? `Room for ${plan.courtLimit} courts.` : 'Unlimited courts.'}
        </p>
      </section>

      <section className="grid gap-4" aria-labelledby="plans-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="plans-title" className="section-title">
            Plans
          </h2>
          <PeriodToggle months={months} onChange={setMonths} />
        </div>
        {checkout.isError ? (
          <p className="form-error" role="alert">
            {errorMessage(checkout.error)}
          </p>
        ) : null}
        <PlanCards
          months={months}
          current={plan.plan === 'trial' ? null : plan.plan}
          action={(id) => (
            <Button
              variant="primary"
              shape="pill"
              size="lg"
              block
              pending={checkout.isPending && choosing === id}
              disabled={checkout.isPending}
              onClick={() => {
                setChoosing(id);
                checkout.mutate(id);
              }}
            >
              {plan.plan === id ? 'Renew' : 'Choose'} {PLANS[id].name}
            </Button>
          )}
        />
      </section>

      <section className="grid gap-3" aria-labelledby="orders-title">
        <h2 id="orders-title" className="section-title">
          Payments to Lob
        </h2>
        {billing.isPending ? (
          <PageSkeleton rows={2} />
        ) : billing.isError ? (
          <ErrorState error={billing.error} onRetry={() => void billing.refetch()} />
        ) : billing.data.orders.length === 0 ? (
          <EmptyState>No payments yet. Your first one shows here.</EmptyState>
        ) : (
          <div className="card table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Plan</th>
                  <th scope="col">Period</th>
                  <th scope="col" className="num">
                    Amount
                  </th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {billing.data.orders.map((o) => (
                  <tr key={o.id}>
                    <td className="whitespace-nowrap">{stampDate(o.createdAt, club.utcOffsetMin)}</td>
                    <td>{PLANS[o.plan].name}</td>
                    <td>{o.months === 1 ? '1 month' : `${o.months} months`}</td>
                    <td className="num">{formatIdr(o.amountIdr)}</td>
                    <td>
                      {o.status === 'paid' ? (
                        <Badge tone="success">Paid</Badge>
                      ) : o.status === 'failed' ? (
                        <Badge tone="error">Failed</Badge>
                      ) : (
                        <Badge tone="warn">Pending</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
