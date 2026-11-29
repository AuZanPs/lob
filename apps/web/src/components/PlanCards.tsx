import { BILLING_PERIODS, PLANS, PLAN_IDS, formatIdr, planPrice, type PlanId } from '@lob/shared';
import type { ReactNode } from 'react';
import { CheckIcon } from './icons';

export type Months = 1 | 12;

export function PeriodToggle({ months, onChange }: { months: Months; onChange: (m: Months) => void }) {
  const yearly = BILLING_PERIODS.find((p) => p.months === 12);
  return (
    <div className="segmented" role="group" aria-label="Billing period">
      <button
        type="button"
        className="segmented__item"
        aria-pressed={months === 1}
        onClick={() => onChange(1)}
      >
        Monthly
      </button>
      <button
        type="button"
        className="segmented__item"
        aria-pressed={months === 12}
        onClick={() => onChange(12)}
      >
        12 months{yearly ? `, ${yearly.freeMonths} free` : ''}
      </button>
    </div>
  );
}

export function planPriceLines(id: PlanId, months: Months) {
  if (months === 1) {
    return { main: formatIdr(PLANS[id].priceIdr), unit: 'per month', sub: 'Billed monthly' };
  }
  const total = planPrice(id, 12);
  const free = BILLING_PERIODS.find((p) => p.months === 12)?.freeMonths ?? 0;
  return {
    main: formatIdr(total),
    unit: 'for 12 months',
    sub: `${formatIdr(Math.round(total / 12))} a month, ${free} months free`,
  };
}

export function PlanCards({
  months,
  action,
  current,
  featured,
}: {
  months: Months;
  action: (id: PlanId) => ReactNode;
  current?: PlanId | null;
  /** Drawn with a stronger edge: the plan most clubs should look at first. */
  featured?: PlanId;
}) {
  return (
    <div className="plans">
      {PLAN_IDS.map((id) => {
        const plan = PLANS[id];
        const price = planPriceLines(id, months);
        return (
          <article
            key={id}
            className="plan"
            data-featured={featured === id ? 'true' : undefined}
            data-current={current === id ? 'true' : undefined}
            aria-labelledby={`plan-${id}`}
          >
            <div className="plan__head">
              <h3 id={`plan-${id}`} className="plan__name">
                {plan.name}
                {current === id ? <span className="plan__current">Current plan</span> : null}
              </h3>
              <p className="plan__blurb">{plan.blurb}</p>
            </div>
            <p className="plan__price">
              <span className="plan__amount">{price.main}</span>
              <span className="plan__unit">{price.unit}</span>
            </p>
            <p className="plan__sub">{price.sub}</p>
            <ul className="plan__features">
              {plan.features.map((f) => (
                <li key={f}>
                  <CheckIcon size={18} />
                  {f}
                </li>
              ))}
            </ul>
            <div className="plan__action">{action(id)}</div>
          </article>
        );
      })}
    </div>
  );
}
