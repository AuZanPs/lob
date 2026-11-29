import {
  ALL_DAYS,
  WEEKDAYS,
  WEEKDAY_SHORT,
  WEEKEND,
  dayInMask,
  formatIdr,
  formatIdrShort,
  minutesLabel,
  priceRuleSchema,
  ruleFor,
  type CourtDto,
  type PriceRule,
  type PriceRuleDto,
} from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Button, chip } from '../../components/Button';
import { MoneyInput } from '../../components/Field';
import { AddIcon, ArrowDownIcon, ArrowUpIcon, DeleteIcon, InfoIcon } from '../../components/icons';
import { EmptyState, ErrorState, PageSkeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage } from '../../lib/api';
import { TIME_OPTIONS, halfHours } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, useAdmin } from './AdminLayout';
import { Title } from '../../components/Title';

type Row = {
  key: string;
  label: string;
  days: number;
  startMin: number;
  endMin: number;
  courtId: string | null;
  pricePerHour: number | null;
};

let rowSeq = 0;
const newKey = () => `r${++rowSeq}`;

function toRow(r: PriceRuleDto): Row {
  return { key: newKey(), label: r.label, days: r.days, startMin: r.startMin, endMin: r.endMin, courtId: r.courtId, pricePerHour: r.pricePerHour };
}

export function Pricing() {
  const { clubId, club } = useAdmin();
  const rules = useQuery({
    queryKey: qk.admin.priceRules(clubId),
    queryFn: () => api<PriceRuleDto[]>(adminPath(clubId, '/price-rules')),
  });
  const courts = useQuery({
    queryKey: qk.admin.courts(clubId),
    queryFn: () => api<CourtDto[]>(adminPath(clubId, '/courts')),
  });

  return (
    <div className="grid gap-6">
      <Title>{`Pricing · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">Pricing</h1>
          <p className="page-sub">
            Each court has a base hourly price. Rules change it for some days and hours, such as evening
            peak or a weekday morning rate.
          </p>
        </div>
      </div>
      {rules.isPending || courts.isPending ? (
        <PageSkeleton rows={3} />
      ) : rules.isError ? (
        <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />
      ) : courts.isError ? (
        <ErrorState error={courts.error} onRetry={() => void courts.refetch()} />
      ) : (
        <PriceEditor key={rules.dataUpdatedAt} initial={rules.data} courts={courts.data} />
      )}
    </div>
  );
}

function PriceEditor({ initial, courts }: { initial: PriceRuleDto[]; courts: CourtDto[] }) {
  const { clubId, club } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const [rows, setRows] = useState<Row[]>(() => initial.map(toRow));
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const activeCourts = courts.filter((c) => c.active).sort((a, b) => a.sort - b.sort);

  const change = (key: string, patch: Partial<Row>) => {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const move = (index: number, dir: -1 | 1) => {
    setRows((list) => {
      const next = [...list];
      const target = index + dir;
      const a = next[index];
      const b = next[target];
      if (!a || !b) return list;
      next[index] = b;
      next[target] = a;
      return next;
    });
    setDirty(true);
  };
  const remove = (key: string) => {
    setRows((list) => list.filter((r) => r.key !== key));
    setDirty(true);
  };
  const add = () => {
    setRows((list) => [
      ...list,
      {
        key: newKey(),
        label: list.length ? 'Off-peak' : 'Peak',
        days: list.length ? WEEKDAYS : ALL_DAYS,
        startMin: list.length ? 9 * 60 : 17 * 60,
        endMin: list.length ? 15 * 60 : 22 * 60,
        courtId: null,
        pricePerHour: null,
      },
    ]);
    setDirty(true);
  };

  const save = useMutation({
    mutationFn: (body: { rules: unknown[] }) =>
      api<PriceRuleDto[]>(adminPath(clubId, '/price-rules'), { method: 'PUT', body }),
    onSuccess: (saved) => {
      qc.setQueryData(qk.admin.priceRules(clubId), saved);
      void qc.invalidateQueries({ queryKey: ['club', club.slug] });
      void qc.invalidateQueries({ queryKey: [...qk.admin.all(clubId), 'overview'] });
      setDirty(false);
      toast.show('Prices saved.');
    },
  });

  function onSave() {
    const out: unknown[] = [];
    const errs: Record<string, string> = {};
    for (const r of rows) {
      const parsed = priceRuleSchema.safeParse({
        courtId: r.courtId,
        days: r.days,
        startMin: r.startMin,
        endMin: r.endMin,
        pricePerHour: r.pricePerHour ?? 0,
        label: r.label,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = String(issue?.path[0] ?? '');
        errs[r.key] =
          field === 'days'
            ? 'Pick at least one day.'
            : field === 'pricePerHour'
              ? `Enter a price of at least ${formatIdr(10_000)}.`
              : field === 'label'
                ? 'Give the rule a name.'
                : (issue?.message ?? 'Check this rule.');
      } else out.push(parsed.data);
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate({ rules: out });
  }

  const validRules: PriceRule[] = rows
    .filter((r) => r.pricePerHour != null && r.endMin > r.startMin && r.days > 0)
    .map((r) => ({ ...r, pricePerHour: r.pricePerHour ?? 0 }));

  return (
    <div className="grid gap-8">
      <section className="grid gap-4" aria-labelledby="rules-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="rules-title" className="section-title">
            Rules
          </h2>
          <Button variant="outline" shape="pill" onClick={add}>
            <AddIcon />
            Add rule
          </Button>
        </div>
        <p className="banner">
          <InfoIcon />
          <span>When rules overlap, the one lower in the list wins. Put a narrow promotion below a broad peak rule.</span>
        </p>
        {rows.length === 0 ? (
          <EmptyState action={<Button variant="primary" shape="pill" onClick={add}>Add a peak rule</Button>}>
            No rules yet, so every half hour costs the court’s base price.
          </EmptyState>
        ) : (
          <ol className="rules">
            {rows.map((r, i) => (
              <li key={r.key} className="rule" aria-label={`Rule ${i + 1}: ${r.label || 'unnamed'}`}>
                <div className="rule__grid">
                  <div className="field">
                    <label className="field__label" htmlFor={`${r.key}-label`}>
                      Name
                    </label>
                    <input
                      id={`${r.key}-label`}
                      className="input"
                      maxLength={30}
                      value={r.label}
                      onChange={(e) => change(r.key, { label: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label className="field__label" htmlFor={`${r.key}-price`}>
                      Price per hour
                    </label>
                    <MoneyInput id={`${r.key}-price`} value={r.pricePerHour} onChange={(v) => change(r.key, { pricePerHour: v })} />
                  </div>
                  <div className="field">
                    <label className="field__label" htmlFor={`${r.key}-court`}>
                      Court
                    </label>
                    <select
                      id={`${r.key}-court`}
                      className="select"
                      value={r.courtId ?? ''}
                      onChange={(e) => change(r.key, { courtId: e.target.value || null })}
                    >
                      <option value="">All courts</option>
                      {courts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <span className="field__label" id={`${r.key}-time`}>
                      Time
                    </span>
                    <div className="flex items-center gap-2" role="group" aria-labelledby={`${r.key}-time`}>
                      <select
                        className="select"
                        aria-label="From"
                        value={r.startMin}
                        onChange={(e) => change(r.key, { startMin: Number(e.target.value) })}
                      >
                        {TIME_OPTIONS.slice(0, -1).map((m) => (
                          <option key={m} value={m}>
                            {minutesLabel(m)}
                          </option>
                        ))}
                      </select>
                      <span className="muted text-sm" aria-hidden="true">
                        to
                      </span>
                      <select
                        className="select"
                        aria-label="Until"
                        value={r.endMin}
                        onChange={(e) => change(r.key, { endMin: Number(e.target.value) })}
                      >
                        {TIME_OPTIONS.slice(1).map((m) => (
                          <option key={m} value={m}>
                            {minutesLabel(m)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
                <div className="rule__days">
                  <span className="field__label" id={`${r.key}-days`}>
                    Days
                  </span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby={`${r.key}-days`}>
                    {WEEKDAY_SHORT.map((d, wd) => (
                      <button
                        key={d}
                        type="button"
                        className={chip()}
                        aria-pressed={dayInMask(r.days, wd)}
                        onClick={() => change(r.key, { days: r.days ^ (1 << wd) })}
                      >
                        {d}
                      </button>
                    ))}
                    <span className="mx-1 self-center text-faint" aria-hidden="true">
                      ·
                    </span>
                    <button type="button" className={chip()} aria-pressed={r.days === WEEKDAYS} onClick={() => change(r.key, { days: WEEKDAYS })}>
                      Mon–Fri
                    </button>
                    <button type="button" className={chip()} aria-pressed={r.days === WEEKEND} onClick={() => change(r.key, { days: WEEKEND })}>
                      Weekend
                    </button>
                    <button type="button" className={chip()} aria-pressed={r.days === ALL_DAYS} onClick={() => change(r.key, { days: ALL_DAYS })}>
                      Every day
                    </button>
                  </div>
                </div>
                <div className="rule__tools">
                  {errors[r.key] ? (
                    <p className="field__error mr-auto" role="alert">
                      {errors[r.key]}
                    </p>
                  ) : (
                    <span className="mr-auto" />
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUpIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Move down"
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    <ArrowDownIcon />
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => remove(r.key)}>
                    <DeleteIcon />
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="save-bar" data-dirty={dirty ? 'true' : undefined}>
          {save.isError ? (
            <p className="field__error" role="alert">
              {errorMessage(save.error)}
            </p>
          ) : (
            <p className="muted text-sm">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</p>
          )}
          <Button variant="primary" onClick={onSave} pending={save.isPending} disabled={!dirty}>
            Save prices
          </Button>
        </div>
      </section>

      {activeCourts.length ? <PricePreview courts={activeCourts} rules={validRules} /> : null}
    </div>
  );
}

function PricePreview({ courts, rules }: { courts: CourtDto[]; rules: PriceRule[] }) {
  const { club } = useAdmin();
  const [courtId, setCourtId] = useState(courts[0]?.id ?? '');
  const [weekday, setWeekday] = useState(() => new Date().getDay());
  const court = courts.find((c) => c.id === courtId) ?? courts[0];

  const segments = useMemo(() => {
    if (!court) return [];
    const out: { start: number; end: number; price: number; label: string }[] = [];
    for (const m of halfHours(club.openMin, club.closeMin)) {
      const rule = ruleFor(rules, court.id, weekday, m);
      const price = rule?.pricePerHour ?? court.basePricePerHour;
      const label = rule?.label ?? 'Base';
      const last = out[out.length - 1];
      if (last && last.price === price && last.label === label) last.end = m + 30;
      else out.push({ start: m, end: m + 30, price, label });
    }
    return out;
  }, [court, rules, weekday, club.openMin, club.closeMin]);

  const prices = [...new Set(segments.map((s) => s.price))].sort((a, b) => a - b);
  const tone = (price: number) => (prices.length <= 1 ? 0 : prices.indexOf(price) / (prices.length - 1));
  const span = Math.max(1, club.closeMin - club.openMin);

  return (
    <section className="grid gap-4" aria-labelledby="preview-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="preview-title" className="section-title">
            Preview
          </h2>
          <p className="muted text-sm">The hourly price across the day, before member discounts. Unsaved changes included.</p>
        </div>
        <select className="select w-auto" aria-label="Court" value={court?.id ?? ''} onChange={(e) => setCourtId(e.target.value)}>
          {courts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Weekday">
        {WEEKDAY_SHORT.map((d, wd) => (
          <button key={d} type="button" className={chip()} aria-pressed={weekday === wd} onClick={() => setWeekday(wd)}>
            {d}
          </button>
        ))}
      </div>
      <div className="price-strip" aria-hidden="true">
        {segments.map((s) => (
          <span
            key={s.start}
            className="price-strip__seg"
            style={{
              flexGrow: s.end - s.start,
              background: `color-mix(in oklch, var(--fg) ${Math.round(6 + tone(s.price) * 24)}%, var(--bg))`,
            }}
            title={`${minutesLabel(s.start)}–${minutesLabel(s.end)} ${s.label} ${formatIdr(s.price)}`}
          >
            {(s.end - s.start) / span > 0.09 ? (
              <>
                <strong>{formatIdrShort(s.price)}</strong>
                <small>{s.label}</small>
              </>
            ) : null}
          </span>
        ))}
      </div>
      <div className="price-strip__axis" aria-hidden="true">
        <span>{minutesLabel(club.openMin)}</span>
        <span>{minutesLabel(club.closeMin)}</span>
      </div>
      <table className="table">
        <caption className="sr-only">
          Prices on {WEEKDAY_SHORT[weekday]} for {court?.name}
        </caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            <th scope="col">Rule</th>
            <th scope="col" className="num">
              Per hour
            </th>
          </tr>
        </thead>
        <tbody>
          {segments.map((s) => (
            <tr key={s.start}>
              <td className="tabular">
                {minutesLabel(s.start)}–{minutesLabel(s.end)}
              </td>
              <td>{s.label}</td>
              <td className="num">{formatIdr(s.price)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
