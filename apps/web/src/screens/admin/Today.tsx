import {
  SPORT_LABEL,
  SLOT_STEP_MIN,
  addDays,
  adminBookingSchema,
  dateKeyAt,
  dateLabel,
  formatIdr,
  formatIdrShort,
  levelRangeLabel,
  minutesLabel,
  priceBooking,
  weekdayOf,
  whatsappLink,
  WEEKDAY_SHORT,
  type AdminBookingRow,
  type BookingDto,
  type ClubOverview,
  type CourtDto,
  type PriceRuleDto,
} from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useMemo, useState, type FormEvent } from 'react';
import { Badge, Button, ButtonAnchor } from '../../components/Button';
import { DateStrip } from '../../components/DateStrip';
import { ConfirmDialog, Dialog } from '../../components/Dialog';
import { Field, MoneyInput, fieldErrors } from '../../components/Field';
import { WhatsappIcon } from '../../components/icons';
import { seatName, shareTag } from '../../components/MatchTicket';
import { EmptyState, ErrorState, Skeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage, isApiError } from '../../lib/api';
import { halfHours, timeRange } from '../../lib/format';
import { qk } from '../../lib/query';
import { adminPath, fetchOverview, useAdmin } from './AdminLayout';
import { Title } from '../../components/Title';

const LIVE = new Set(['held', 'confirmed']);

export function Today() {
  const { clubId, club, base } = useAdmin();
  const today = dateKeyAt(Date.now(), club.utcOffsetMin);
  const [date, setDate] = useState(today);
  const dates = useMemo(
    () => Array.from({ length: 7 + club.bookingWindowDays + 1 }, (_, i) => addDays(today, i - 7)),
    [today, club.bookingWindowDays],
  );
  const overview = useQuery({
    queryKey: qk.admin.overview(clubId, date),
    queryFn: () => fetchOverview(clubId, date),
    initialData: base.date === date ? base : undefined,
    refetchInterval: 60_000,
  });
  const rules = useQuery({
    queryKey: qk.admin.priceRules(clubId),
    queryFn: () => api<PriceRuleDto[]>(adminPath(clubId, '/price-rules')),
  });

  return (
    <div className="grid gap-6">
      <Title>{`Today · ${club.name}`}</Title>
      <div className="admin-head">
        <div>
          <h1 className="page-title">{date === today ? 'Today' : dateLabel(date)}</h1>
          <p className="page-sub">
            {date === today ? dateLabel(date) : date < today ? 'Past day' : 'Upcoming day'} ·{' '}
            {minutesLabel(club.openMin)}–{minutesLabel(club.closeMin)}
          </p>
        </div>
        {date !== today ? (
          <Button variant="outline" shape="pill" onClick={() => setDate(today)}>
            Back to today
          </Button>
        ) : null}
      </div>
      <DateStrip dates={dates} value={date} onChange={setDate} today={today} />

      {overview.isPending ? (
        <div className="grid gap-4" role="status" aria-label="Loading the day">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      ) : overview.isError ? (
        <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
      ) : (
        <DayView
          data={overview.data}
          rules={rules.data ?? []}
          onPickDate={setDate}
          today={today}
        />
      )}
    </div>
  );
}

function DayView({
  data,
  rules,
  onPickDate,
  today,
}: {
  data: ClubOverview;
  rules: PriceRuleDto[];
  onPickDate: (d: string) => void;
  today: string;
}) {
  const { stats, week, club } = data;
  const maxPaid = Math.max(1, ...week.map((w) => w.paidIdr));
  return (
    <>
      <div className="metrics">
        <div className="metric">
          <span className="metric__label">{data.date === today ? 'Paid today' : 'Paid'}</span>
          <span className="metric__value">{formatIdr(stats.paidIdr)}</span>
          <span className="metric__sub">{stats.bookings} {stats.bookings === 1 ? 'booking' : 'bookings'}</span>
        </div>
        <div className="metric">
          <span className="metric__label">Still owed</span>
          <span className="metric__value">{formatIdr(stats.outstandingIdr)}</span>
          <span className="metric__sub">By players on confirmed games</span>
        </div>
        <div className="metric">
          <span className="metric__label">Occupancy</span>
          <span className="metric__value">{Math.round(stats.occupancy * 100)}%</span>
          <span className="metric__sub">Of open court time</span>
        </div>
        <div className="metric">
          <span className="metric__label">Open matches</span>
          <span className="metric__value">{stats.openMatches}</span>
          <span className="metric__sub">With seats to fill</span>
        </div>
      </div>

      {week.length ? (
        <section className="week" aria-labelledby="week-title">
          <h2 id="week-title" className="eyebrow">
            Paid, 7 days
          </h2>
          <div className="week__bars">
            {week.map((w) => (
              <button
                key={w.date}
                type="button"
                className="week__bar"
                aria-pressed={w.date === data.date}
                aria-label={`${dateLabel(w.date)}: ${formatIdr(w.paidIdr)} paid, ${Math.round(w.occupancy * 100)}% booked`}
                onClick={() => onPickDate(w.date)}
              >
                <span className="week__value">{w.paidIdr ? formatIdrShort(w.paidIdr) : '–'}</span>
                <span className="week__track">
                  <span className="week__fill" style={{ height: `${Math.max(2, (w.paidIdr / maxPaid) * 100)}%` }} />
                </span>
                <span className="week__day">{w.date === today ? 'Today' : WEEKDAY_SHORT[weekdayOf(w.date)]}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <DayGrid data={data} club={club} rules={rules} />
    </>
  );
}

type Cell = { court: CourtDto; startMin: number; maxDuration: number };

function DayGrid({
  data,
  club,
  rules,
}: {
  data: ClubOverview;
  club: ClubOverview['club'];
  rules: PriceRuleDto[];
}) {
  const courts = club.courts.filter((c) => c.active).sort((a, b) => a.sort - b.sort);
  const rows = halfHours(club.openMin, club.closeMin);
  const live = data.bookings.filter((b) => LIVE.has(b.status));
  const [cell, setCell] = useState<Cell | null>(null);
  const [open, setOpen] = useState<AdminBookingRow | null>(null);

  if (courts.length === 0) {
    return <EmptyState>Add a court to see the day grid.</EmptyState>;
  }

  const occupied = new Map<string, Set<number>>();
  for (const b of live) {
    const set = occupied.get(b.courtId) ?? new Set<number>();
    for (let m = b.startMin; m < b.startMin + b.durationMin; m += SLOT_STEP_MIN) set.add(m);
    occupied.set(b.courtId, set);
  }
  const maxFrom = (courtId: string, start: number) => {
    const set = occupied.get(courtId);
    let end = start;
    while (end < club.closeMin && !set?.has(end)) end += SLOT_STEP_MIN;
    return end - start;
  };
  const rowOf = (m: number) => Math.floor((m - club.openMin) / SLOT_STEP_MIN) + 2;

  return (
    <section aria-labelledby="grid-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="grid-title" className="section-title">
          Courts
        </h2>
        <ul className="grid-legend m-0" aria-label="Legend">
          <li>
            <span className="grid-legend__swatch day-swatch--online" />
            Online
          </li>
          <li>
            <span className="grid-legend__swatch day-swatch--walkin" />
            Walk-in
          </li>
          <li>
            <span className="grid-legend__swatch day-swatch--block" />
            Block
          </li>
        </ul>
      </div>
      <p className="muted text-sm">Pick an empty half hour to add a walk-in or block the court.</p>
      <div className="day-grid">
        <div
          className="day-grid__inner"
          style={{
            gridTemplateColumns: `60px repeat(${courts.length}, minmax(128px, 1fr))`,
            gridTemplateRows: `44px repeat(${rows.length}, 40px)`,
          }}
        >
          <div className="day-grid__corner" style={{ gridColumn: 1, gridRow: 1 }} />
          {courts.map((c, i) => (
            <div key={c.id} className="day-grid__court" style={{ gridColumn: i + 2, gridRow: 1 }}>
              {c.name}
              <small>{SPORT_LABEL[c.sport]}</small>
            </div>
          ))}
          {rows.map((m, r) => (
            <Fragment key={m}>
              <div className="day-grid__time" style={{ gridColumn: 1, gridRow: r + 2 }} aria-hidden="true">
                {m % 60 === 0 ? minutesLabel(m) : ''}
              </div>
              {courts.map((c, i) =>
                occupied.get(c.id)?.has(m) ? null : (
                  <button
                    key={c.id}
                    type="button"
                    className="day-grid__empty"
                    style={{ gridColumn: i + 2, gridRow: r + 2 }}
                    aria-label={`Add to ${c.name} at ${minutesLabel(m)}`}
                    onClick={() => setCell({ court: c, startMin: m, maxDuration: maxFrom(c.id, m) })}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                ),
              )}
            </Fragment>
          ))}
          {live.map((b) => {
            const col = courts.findIndex((c) => c.id === b.courtId);
            if (col < 0) return null;
            const start = Math.max(b.startMin, club.openMin);
            const end = Math.min(b.startMin + b.durationMin, club.closeMin);
            if (end <= start) return null;
            const label = b.source === 'block' ? b.note || 'Blocked' : b.hostName || (b.source === 'walkin' ? 'Walk-in' : 'Booking');
            return (
              <button
                key={b.id}
                type="button"
                className={`day-block day-block--${b.source}`}
                data-held={b.status === 'held' ? 'true' : undefined}
                style={{
                  gridColumn: col + 2,
                  gridRow: `${rowOf(start)} / span ${Math.max(1, (end - start) / SLOT_STEP_MIN)}`,
                }}
                aria-label={`${label}, ${courts[col]?.name ?? ''}, ${timeRange(b.startMin, b.durationMin)}. Open details.`}
                onClick={() => setOpen(b)}
              >
                <span className="day-block__title">{label}</span>
                <span className="day-block__time">{timeRange(b.startMin, b.durationMin)}</span>
                {b.source !== 'block' ? (
                  <span className="day-block__money">
                    {formatIdrShort(b.paidIdr)} of {formatIdrShort(b.totalIdr)}
                  </span>
                ) : null}
                <span className="day-block__tags">
                  {b.status === 'held' ? <span>Held</span> : null}
                  {b.match ? <span>Open match</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {cell ? (
        <AddDialog cell={cell} date={data.date} rules={rules} onClose={() => setCell(null)} />
      ) : null}
      <BookingSheet row={open} onClose={() => setOpen(null)} />
    </section>
  );
}

function AddDialog({
  cell,
  date,
  rules,
  onClose,
}: {
  cell: Cell;
  date: string;
  rules: PriceRuleDto[];
  onClose: () => void;
}) {
  const { clubId } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const [kind, setKind] = useState<'walkin' | 'block'>('walkin');
  const options = Array.from({ length: Math.floor(cell.maxDuration / SLOT_STEP_MIN) }, (_, i) => (i + 1) * SLOT_STEP_MIN).filter(
    (d) => d <= 8 * 60,
  );
  const [duration, setDuration] = useState(options.includes(60) ? 60 : (options[0] ?? 30));
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const price = priceBooking({
    courtId: cell.court.id,
    basePricePerHour: cell.court.basePricePerHour,
    rules,
    weekday: weekdayOf(date),
    startMin: cell.startMin,
    durationMin: duration,
  });

  const add = useMutation({
    mutationFn: (body: unknown) => api<AdminBookingRow>(adminPath(clubId, '/bookings'), { method: 'POST', body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...qk.admin.all(clubId), 'overview'] });
      toast.show(kind === 'walkin' ? 'Walk-in added.' : 'Court blocked.');
      onClose();
    },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = adminBookingSchema.safeParse({
      courtId: cell.court.id,
      date,
      startMin: cell.startMin,
      durationMin: duration,
      kind,
      name: kind === 'walkin' ? name.trim() || undefined : undefined,
      phone: kind === 'walkin' ? phone : undefined,
      amountIdr: kind === 'walkin' && amount != null ? amount : undefined,
      note: note.trim() || undefined,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    add.mutate(parsed.data);
  }

  const formId = 'add-booking-form';
  const addError = add.isError
    ? isApiError(add.error, 'slot_taken')
      ? 'That time was just booked. Close this and pick another slot.'
      : errorMessage(add.error)
    : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${cell.court.name}, ${minutesLabel(cell.startMin)}`}
      description={dateLabel(date)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" pending={add.isPending}>
            {kind === 'walkin' ? 'Add walk-in' : 'Block court'}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={onSubmit} noValidate>
        <div className="segmented w-full" role="group" aria-label="Type">
          <button type="button" className="segmented__item" aria-pressed={kind === 'walkin'} onClick={() => setKind('walkin')}>
            Walk-in
          </button>
          <button type="button" className="segmented__item" aria-pressed={kind === 'block'} onClick={() => setKind('block')}>
            Block
          </button>
        </div>
        {addError ? (
          <p className="form-error" role="alert">
            {addError}
          </p>
        ) : null}
        <Field label="Length" error={errors.durationMin}>
          {(p) => (
            <select {...p} className="select" value={duration} onChange={(e) => setDuration(Number(e.target.value))}>
              {options.map((d) => (
                <option key={d} value={d}>
                  {d} min, until {minutesLabel(cell.startMin + d)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {kind === 'walkin' ? (
          <>
            <div className="form-row form-row--2">
              <Field label="Name" error={errors.name}>
                {(p) => <input {...p} className="input" value={name} onChange={(e) => setName(e.target.value)} />}
              </Field>
              <Field label="Phone" error={errors.phone}>
                {(p) => (
                  <input {...p} className="input" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                )}
              </Field>
            </div>
            <Field
              label="Amount taken"
              error={errors.amountIdr}
              hint={`Leave empty to use the court price, ${formatIdr(price)}.`}
            >
              {(p) => <MoneyInput {...p} value={amount} onChange={setAmount} placeholder={new Intl.NumberFormat('id-ID').format(price)} />}
            </Field>
          </>
        ) : null}
        <Field label={kind === 'block' ? 'Reason' : 'Note'} hint={kind === 'block' ? 'For example coaching, a tournament or maintenance.' : 'Optional.'} error={errors.note}>
          {(p) => (
            <input
              {...p}
              className="input"
              maxLength={120}
              placeholder={kind === 'block' ? 'Coaching' : ''}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}

function BookingSheet({ row, onClose }: { row: AdminBookingRow | null; onClose: () => void }) {
  const { clubId } = useAdmin();
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const id = row?.id ?? '';
  const booking = useQuery({
    queryKey: qk.admin.booking(clubId, id),
    queryFn: () => api<BookingDto>(adminPath(clubId, `/bookings/${encodeURIComponent(id)}`)),
    enabled: Boolean(row),
  });
  const refreshDay = () => void qc.invalidateQueries({ queryKey: [...qk.admin.all(clubId), 'overview'] });

  const markPaid = useMutation({
    mutationFn: (shareId: string) =>
      api<BookingDto>(adminPath(clubId, `/shares/${encodeURIComponent(shareId)}/mark-paid`), { method: 'POST' }),
    onSuccess: (b) => {
      qc.setQueryData(qk.admin.booking(clubId, b.id), b);
      refreshDay();
      toast.show('Marked as paid at the desk.');
    },
    onError: (err) => toast.show(errorMessage(err), 'error'),
  });
  const cancel = useMutation({
    mutationFn: () => api<AdminBookingRow>(adminPath(clubId, `/bookings/${encodeURIComponent(id)}/cancel`), { method: 'POST' }),
    onSuccess: () => {
      refreshDay();
      setConfirm(false);
      toast.show(row?.source === 'block' ? 'Block removed.' : 'Booking cancelled.');
      onClose();
    },
  });

  const isBlock = row?.source === 'block';
  const b = booking.data;

  return (
    <>
      <Dialog
        open={Boolean(row)}
        onClose={onClose}
        side="right"
        title={row ? (isBlock ? row.note || 'Blocked' : row.hostName || (row.source === 'walkin' ? 'Walk-in' : 'Booking')) : ''}
        description={row ? `${timeRange(row.startMin, row.durationMin)} · ${row.source === 'online' ? 'Booked online' : isBlock ? 'Court block' : 'Walk-in'}` : undefined}
        footer={
          row ? (
            <Button variant="danger" onClick={() => setConfirm(true)}>
              {isBlock ? 'Remove block' : 'Cancel booking'}
            </Button>
          ) : null
        }
      >
        {row ? (
          <div className="grid gap-5">
            <div className="flex flex-wrap gap-2">
              {row.status === 'held' ? <Badge tone="warn">Held, waiting for the host to pay</Badge> : <Badge tone="success">Confirmed</Badge>}
              {row.match ? <Badge tone="outline">Open match · {levelRangeLabel(row.match.levelMin, row.match.levelMax)}</Badge> : null}
            </div>
            {row.hostPhone ? (
              <ButtonAnchor
                href={whatsappLink(
                  `${row.hostName ? `Hi ${row.hostName}` : 'Hi'}, about your court at ${timeRange(row.startMin, row.durationMin)}.`,
                  row.hostPhone,
                )}
                target="_blank"
                rel="noopener noreferrer"
                variant="outline"
              >
                <WhatsappIcon />
                {row.hostPhone}
              </ButtonAnchor>
            ) : null}
            {isBlock ? (
              <p className="muted text-sm">This court is closed to bookings for this time.</p>
            ) : booking.isPending ? (
              <div className="grid gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : booking.isError ? (
              <ErrorState error={booking.error} onRetry={() => void booking.refetch()} />
            ) : b ? (
              <>
                <dl className="summary__price">
                  <div>
                    <dt>Total</dt>
                    <dd>{formatIdr(b.totalIdr)}</dd>
                  </div>
                  <div>
                    <dt>Paid</dt>
                    <dd>{formatIdr(b.paidIdr)}</dd>
                  </div>
                  <div className="summary__due">
                    <dt>Owed</dt>
                    <dd>{formatIdr(Math.max(0, b.totalIdr - b.paidIdr))}</dd>
                  </div>
                </dl>
                <div className="grid gap-2">
                  <h3 className="eyebrow">Seats</h3>
                  <ul className="seat-list">
                    {[...b.shares]
                      .sort((x, y) => x.seat - y.seat)
                      .map((s) => (
                        <li key={s.id}>
                          <span className="grid min-w-0">
                            <span className="font-medium">{seatName(s)}</span>
                            <span className="text-xs text-muted tabular">
                              {formatIdr(s.amountIdr)} · {shareTag(s)}
                            </span>
                          </span>
                          {s.status === 'pending' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              pending={markPaid.isPending && markPaid.variables === s.id}
                              disabled={markPaid.isPending}
                              onClick={() => markPaid.mutate(s.id)}
                            >
                              Mark paid
                            </Button>
                          ) : s.status === 'paid' ? (
                            <Badge tone="success">Paid</Badge>
                          ) : null}
                        </li>
                      ))}
                  </ul>
                </div>
                {b.note ? <p className="muted text-sm">Note: {b.note}</p> : null}
              </>
            ) : null}
          </div>
        ) : null}
      </Dialog>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => cancel.mutate()}
        title={isBlock ? 'Remove this block?' : 'Cancel this booking?'}
        description={
          isBlock
            ? 'The court opens for bookings again.'
            : 'Every player loses their seat. Refund paid shares from your Midtrans dashboard or at the desk.'
        }
        confirmLabel={isBlock ? 'Remove block' : 'Cancel booking'}
        pending={cancel.isPending}
        error={cancel.isError ? errorMessage(cancel.error) : null}
      />
    </>
  );
}
