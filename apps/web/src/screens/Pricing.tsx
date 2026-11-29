import { PLANS, PLAN_IDS, TRIAL_DAYS, formatIdr, type PlanId } from '@lob/shared';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink } from '../components/Button';
import { CheckIcon } from '../components/icons';
import { PeriodToggle, PlanCards, planPriceLines, type Months } from '../components/PlanCards';
import { Title } from '../components/Title';
import { Faq } from './Landing';

type Cell = boolean | string;
type Row = { label: string; cells: Record<PlanId, Cell> };

const all = (v: Cell): Record<PlanId, Cell> => ({ starter: v, club: v, venue: v });

const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'Courts and booking',
    rows: [
      {
        label: 'Courts',
        cells: {
          starter: `Up to ${PLANS.starter.maxCourts}`,
          club: `Up to ${PLANS.club.maxCourts}`,
          venue: 'Unlimited',
        },
      },
      { label: 'Your own booking page', cells: all(true) },
      { label: 'Split pay per seat by QRIS and e-wallets', cells: all(true) },
      { label: 'Open matches by level', cells: all(true) },
      { label: 'WhatsApp share and invite links', cells: all(true) },
      { label: 'Padel and pickleball courts', cells: all(true) },
      { label: 'Peak and off-peak pricing', cells: { starter: false, club: true, venue: true } },
      { label: 'Memberships with member rates', cells: { starter: false, club: true, venue: true } },
      { label: 'Walk-ins and court blocks', cells: { starter: false, club: true, venue: true } },
    ],
  },
  {
    title: 'Money',
    rows: [
      { label: 'Commission on bookings', cells: all('None') },
      { label: 'Players pay into your own Midtrans account', cells: all(true) },
      { label: 'Refund tracking for cancelled games', cells: all(true) },
    ],
  },
  {
    title: 'Team and support',
    rows: [
      { label: 'Staff accounts', cells: { starter: '1', club: '1', venue: 'Several' } },
      { label: 'Priority WhatsApp support', cells: { starter: false, club: false, venue: true } },
      { label: 'Data export', cells: { starter: false, club: false, venue: true } },
    ],
  },
];

const BILLING_FAQ = [
  {
    q: 'How does the trial work?',
    a: `Every new club gets ${TRIAL_DAYS} days with the Club plan’s features. No card is needed to start. Your booking page takes real bookings during the trial.`,
  },
  {
    q: 'What happens when the trial or a plan ends?',
    a: 'Your booking page stays up and your data stays, but it stops taking new bookings until you pick a plan. Games already booked still happen.',
  },
  {
    q: 'How do I pay for Lob?',
    a: 'From Billing in your club admin, through Midtrans: QRIS, e-wallets, virtual account bank transfer or card. Pay for one month or twelve at a time.',
  },
  {
    q: 'Does a plan renew by itself?',
    a: 'No. Each payment covers the months you chose. We remind you in the admin as the end date comes close, and you renew when you want to.',
  },
  {
    q: 'Can I cancel?',
    a: 'Yes, at any time: simply do not renew. Nothing more is charged. The time you already paid for stays active until it ends.',
  },
  {
    q: 'Can I get a refund on a plan?',
    a: 'A period you have started is not refunded, but if you were charged twice or by mistake, we send it back. The refund policy has the details.',
  },
  {
    q: 'Can I change plans?',
    a: 'Yes. Pick another plan in Billing and pay for it; the new plan starts at once. If you add courts beyond your plan, the admin asks you to move up first.',
  },
];

function Mark({ value }: { value: Cell }) {
  if (value === true) {
    return (
      <>
        <CheckIcon size={20} />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (value === false) {
    return (
      <span className="no">
        <span aria-hidden="true">–</span>
        <span className="sr-only">Not included</span>
      </span>
    );
  }
  return <span className="tabular">{value}</span>;
}

function CompareTable({ months }: { months: Months }) {
  return (
    <div className="compare-scroll">
      <table className="compare-table">
        <caption>Compare plans</caption>
        <thead>
          <tr>
            <td />
            {PLAN_IDS.map((id) => {
              const price = planPriceLines(id, months);
              return (
                <th key={id} scope="col">
                  {PLANS[id].name}
                  <small>
                    {price.main} {price.unit}
                  </small>
                </th>
              );
            })}
          </tr>
        </thead>
        {GROUPS.map((g) => (
          <tbody key={g.title}>
            <tr className="group">
              <th scope="colgroup" colSpan={PLAN_IDS.length + 1}>
                {g.title}
              </th>
            </tr>
            {g.rows.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                {PLAN_IDS.map((id) => (
                  <td key={id}>
                    <Mark value={r.cells[id]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function PricingPage() {
  const [months, setMonths] = useState<Months>(1);
  return (
    <div className="landing">
      <Title>Pricing · Lob</Title>
      <section className="landing-section !border-t-0">
        <div className="landing-wrap grid gap-12">
          <div className="landing-head landing-head--row !mb-0">
            <div className="grid gap-4">
              <p className="eyebrow">Pricing</p>
              <h1 className="landing-title">One flat price. No commission.</h1>
              <p className="landing-lede">
                Pay for Lob by the month, never by the booking. Every plan starts with a {TRIAL_DAYS}-day
                trial and needs no card. Prices in rupiah.
              </p>
            </div>
            <PeriodToggle months={months} onChange={setMonths} />
          </div>
          <PlanCards
            months={months}
            featured="club"
            action={(id) => (
              <ButtonLink
                to="/start"
                variant={id === 'club' ? 'primary' : 'outline'}
                shape="pill"
                size="lg"
                block
              >
                Start free trial
              </ButtonLink>
            )}
          />
          <CompareTable months={months} />
        </div>
      </section>
      <section className="landing-section" aria-labelledby="billing-faq">
        <div className="landing-wrap landing-faq">
          <div className="grid content-start gap-4">
            <h2 id="billing-faq" className="landing-title">
              Billing, trial and cancelling
            </h2>
            <p className="landing-lede">
              Player payments never pass through Lob, so these answers are only about what your club pays
              us.{' '}
              <Link to="/refunds" className="text-link">
                Refund policy
              </Link>
            </p>
          </div>
          <Faq items={BILLING_FAQ} />
        </div>
      </section>
      <CloseCta>
        From {formatIdr(PLANS.starter.priceIdr)} a month after the trial.
      </CloseCta>
    </div>
  );
}

function CloseCta({ children }: { children: ReactNode }) {
  return (
    <section className="landing-close" aria-labelledby="pricing-close">
      <div className="landing-wrap landing-close__inner">
        <h2 id="pricing-close" className="landing-title">
          Try it on your own courts.
        </h2>
        <p className="landing-lede">{children}</p>
        <ButtonLink to="/start" variant="lob" shape="pill" size="xl">
          Start your {TRIAL_DAYS}-day trial
        </ButtonLink>
      </div>
    </section>
  );
}
