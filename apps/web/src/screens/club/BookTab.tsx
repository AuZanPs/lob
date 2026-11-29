import {
  DURATIONS_MIN,
  LEVEL_MAX,
  LEVEL_MIN,
  SEATS_PER_SPORT,
  SLOT_STEP_MIN,
  SPORT_LABEL,
  addDays,
  applyDiscount,
  createBookingSchema,
  dateKeyAt,
  dateLabel,
  formatIdr,
  formatIdrShort,
  minutesLabel,
  splitShares,
  type Availability,
  type AvailabilitySlot,
  type CourtDto,
  type CreateBookingResult,
  type Me,
  type PublicClub,
  type Sport,
} from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { Button, chip } from '../../components/Button';
import { DateStrip } from '../../components/DateStrip';
import { Dialog } from '../../components/Dialog';
import { FormError, Switch } from '../../components/Field';
import { XIcon } from '../../components/icons';
import { LevelRange } from '../../components/LevelRange';
import { EmptyState, ErrorState, Skeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage, isApiError } from '../../lib/api';
import { signInHref, useSession } from '../../lib/auth';
import { halfHours, sportsOf, timeRange } from '../../lib/format';
import { useMediaQuery } from '../../lib/hooks';
import { qk } from '../../lib/query';

type Duration = (typeof DURATIONS_MIN)[number];
type SlotMap = Map<string, Map<number, AvailabilitySlot>>;
type Selection = { court: CourtDto; start: number; duration: Duration };

function slotMap(data: Availability | undefined): SlotMap {
  const map: SlotMap = new Map();
  for (const court of data?.courts ?? []) {
    map.set(court.courtId, new Map(court.slots.map((s) => [s.startMin, s])));
  }
  return map;
}

/** Game lengths that fit from `start` on this court: every half hour free. */
function fitsAt(slots: Map<number, AvailabilitySlot> | undefined, start: number): Duration[] {
  if (!slots) return [];
  return DURATIONS_MIN.filter((d) => {
    for (let m = start; m < start + d; m += SLOT_STEP_MIN) {
      if (slots.get(m)?.state !== 'free') return false;
    }
    return true;
  });
}

function priceOf(slots: Map<number, AvailabilitySlot> | undefined, start: number, duration: number) {
  let total = 0;
  for (let m = start; m < start + duration; m += SLOT_STEP_MIN) {
    total += ((slots?.get(m)?.pricePerHour ?? 0) * SLOT_STEP_MIN) / 60;
  }
  return Math.round(total);
}

function useMe(enabled: boolean) {
  return useQuery({ queryKey: qk.me, queryFn: () => api<Me>('/api/me'), enabled, staleTime: 60_000 });
}

export function BookTab({ club }: { club: PublicClub }) {
  const [params, setParams] = useSearchParams();
  const wide = useMediaQuery('(min-width: 900px)');
  const today = dateKeyAt(Date.now(), club.utcOffsetMin);

  const memberPlan = club.myMembership
    ? club.membershipPlans.find((p) => p.id === club.myMembership?.planId)
    : undefined;
  const windowDays = Math.max(1, club.bookingWindowDays, memberPlan?.bookingWindowDays ?? 0);
  const dates = useMemo(
    () => Array.from({ length: windowDays }, (_, i) => addDays(today, i)),
    [today, windowDays],
  );

  const dateParam = params.get('date');
  const date = dateParam && dates.includes(dateParam) ? dateParam : today;
  const sports = sportsOf(club.courts);
  const sportParam = params.get('sport');
  const sport: Sport | 'all' =
    sportParam === 'padel' || sportParam === 'pickleball' ? sportParam : 'all';
  const courts = club.courts
    .filter((c) => c.active && (sport === 'all' || c.sport === sport))
    .sort((a, b) => a.sort - b.sort);

  const availability = useQuery({
    queryKey: qk.availability(club.slug, date),
    queryFn: () =>
      api<Availability>(`/api/clubs/${encodeURIComponent(club.slug)}/availability?date=${date}`),
    refetchInterval: 60_000,
  });
  const slots = useMemo(() => slotMap(availability.data), [availability.data]);

  const courtParam = params.get('court');
  const startParam = params.get('start');
  const selectedCourt = courts.find((c) => c.id === courtParam) ?? null;
  const selectedStart = startParam !== null ? Number(startParam) : null;
  const fits =
    selectedCourt && selectedStart !== null ? fitsAt(slots.get(selectedCourt.id), selectedStart) : [];
  const durParam = Number(params.get('dur'));
  const duration: Duration | null = fits.includes(durParam as Duration)
    ? (durParam as Duration)
    : (fits[0] ?? null);
  const selection: Selection | null =
    selectedCourt && selectedStart !== null && duration !== null && availability.data
      ? { court: selectedCourt, start: selectedStart, duration }
      : null;

  const update = (patch: Record<string, string | null>) => {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) {
          if (v === null) n.delete(k);
          else n.set(k, v);
        }
        return n;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  const clearSelection = () => update({ court: null, start: null, dur: null });
  const pick = (court: CourtDto, start: number) =>
    update({ court: court.id, start: String(start), dur: duration ? String(duration) : null });

  // For a phone, one court at a time.
  const phoneCourt = selectedCourt ?? courts.find((c) => c.id === params.get('view')) ?? courts[0] ?? null;

  const rows = halfHours(club.openMin, club.closeMin);
  const disabled = !club.acceptingBookings;

  return (
    <div className={selection && !wide ? 'book book--bar' : 'book'}>
      <div className="book__main">
        <DateStrip
          dates={dates}
          value={date}
          today={today}
          onChange={(d) => update({ date: d === today ? null : d, court: null, start: null, dur: null })}
        />
        {sports.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Sport">
            {(['all', ...sports] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={chip()}
                aria-pressed={sport === s}
                onClick={() => update({ sport: s === 'all' ? null : s, court: null, start: null })}
              >
                {s === 'all' ? 'All courts' : SPORT_LABEL[s]}
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-6">
          {availability.isPending ? (
            wide ? (
              <GridSkeleton courts={Math.max(1, courts.length)} />
            ) : (
              <PhoneSkeleton />
            )
          ) : availability.isError ? (
            <ErrorState
              error={availability.error}
              onRetry={() => void availability.refetch()}
              retrying={availability.isFetching}
            />
          ) : courts.length === 0 ? (
            <EmptyState boxed>This club has no courts open for booking yet.</EmptyState>
          ) : wide ? (
            <CourtGrid
              courts={courts}
              rows={rows}
              slots={slots}
              selection={selection}
              disabled={disabled}
              onPick={pick}
            />
          ) : phoneCourt ? (
            <PhoneTimes
              courts={courts}
              court={phoneCourt}
              rows={rows}
              slots={slots}
              selection={selection}
              disabled={disabled}
              onCourt={(c) => update({ view: c.id, court: null, start: null })}
              onPick={pick}
            />
          ) : null}
          {courts.length ? <GridLegend /> : null}
        </div>
      </div>

      {selection ? (
        <BookingPanel
          key={`${selection.court.id}-${date}-${selection.start}`}
          club={club}
          date={date}
          selection={selection}
          fits={fits}
          slots={slots.get(selection.court.id)}
          disabled={disabled}
          wide={wide}
          onDuration={(d) => update({ dur: String(d) })}
          onClose={clearSelection}
          onTaken={clearSelection}
        />
      ) : wide ? (
        <aside className="book__aside book__aside--empty" aria-label="Your game">
          <p className="section-title">Pick a time</p>
          <p className="muted text-sm">
            Choose a free start time on any court. Games run 60, 90 or 120 minutes, and the price updates as
            you choose.
          </p>
          <p className="kbd-note">Arrow keys move around the grid. Enter picks a time.</p>
        </aside>
      ) : null}
    </div>
  );
}

function GridSkeleton({ courts }: { courts: number }) {
  return (
    <div className="court-grid court-grid--loading" role="status" aria-label="Loading times">
      <div className="grid gap-1 p-2" style={{ gridTemplateColumns: `56px repeat(${courts}, minmax(0, 1fr))` }}>
        <span />
        {Array.from({ length: courts }, (_, i) => (
          <Skeleton key={`h${i}`} className="mx-auto my-2 h-8 w-24" />
        ))}
        {Array.from({ length: 10 }, (_, r) => (
          <Fragment key={r}>
            <Skeleton className="h-4 w-10 self-start" />
            {Array.from({ length: courts }, (_, c) => (
              <Skeleton key={c} className="h-10 w-full" />
            ))}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function PhoneSkeleton() {
  return (
    <div className="grid gap-4" role="status" aria-label="Loading times">
      <div className="flex gap-2">
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-24" />
        <Skeleton className="h-11 w-24" />
      </div>
      <div className="time-list">
        {Array.from({ length: 12 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full" />
        ))}
      </div>
    </div>
  );
}

function slotText(slot: AvailabilitySlot | undefined, fits: Duration[]): string {
  if (!slot) return 'closed';
  if (slot.state === 'taken') return 'booked';
  if (slot.state === 'past') return 'past';
  if (slot.state === 'closed') return 'closed';
  if (fits.length === 0) return 'free for 30 minutes only, too short to book';
  return `free, ${formatIdr(slot.pricePerHour)} per hour${slot.label ? `, ${slot.label}` : ''}`;
}

function inSelection(selection: Selection | null, courtId: string, m: number) {
  return (
    !!selection &&
    selection.court.id === courtId &&
    m >= selection.start &&
    m < selection.start + selection.duration
  );
}

/**
 * Courts across, half hours down. One cell is in the tab order at a time;
 * arrow keys move between cells, Home and End jump along a row, Page Up and
 * Page Down move by two hours, and Enter or Space picks a time.
 */
function CourtGrid({
  courts,
  rows,
  slots,
  selection,
  disabled,
  onPick,
}: {
  courts: CourtDto[];
  rows: number[];
  slots: SlotMap;
  selection: Selection | null;
  disabled: boolean;
  onPick: (court: CourtDto, start: number) => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const firstFree = useMemo(() => {
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < courts.length; c++) {
        const court = courts[c];
        const m = rows[r];
        if (court && m !== undefined && fitsAt(slots.get(court.id), m).length) return { r, c };
      }
    }
    return { r: 0, c: 0 };
  }, [rows, courts, slots]);
  const selectedPos = selection
    ? { r: rows.indexOf(selection.start), c: courts.findIndex((c) => c.id === selection.court.id) }
    : null;
  const [focus, setFocus] = useState<{ r: number; c: number } | null>(null);
  const active =
    focus && focus.r < rows.length && focus.c < courts.length
      ? focus
      : selectedPos && selectedPos.r >= 0 && selectedPos.c >= 0
        ? selectedPos
        : firstFree;

  const move = (r: number, c: number) => {
    const nr = Math.max(0, Math.min(rows.length - 1, r));
    const nc = Math.max(0, Math.min(courts.length - 1, c));
    setFocus({ r: nr, c: nc });
    wrap.current?.querySelector<HTMLElement>(`[data-cell="${nr}:${nc}"]`)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const { r, c } = active;
    const keys: Record<string, () => void> = {
      ArrowUp: () => move(r - 1, c),
      ArrowDown: () => move(r + 1, c),
      ArrowLeft: () => move(r, c - 1),
      ArrowRight: () => move(r, c + 1),
      Home: () => move(e.ctrlKey ? 0 : r, 0),
      End: () => move(e.ctrlKey ? rows.length - 1 : r, courts.length - 1),
      PageUp: () => move(r - 4, c),
      PageDown: () => move(r + 4, c),
    };
    const fn = keys[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  return (
    <div
      className="court-grid"
      ref={wrap}
      role="group"
      aria-label="Court times. Use the arrow keys to move between times."
      onKeyDown={onKeyDown}
    >
      <div
        className="court-grid__inner"
        style={{ gridTemplateColumns: `64px repeat(${courts.length}, minmax(112px, 1fr))` }}
      >
        <div className="court-grid__corner" aria-hidden="true" />
        {courts.map((c) => (
          <div key={c.id} className="court-grid__court">
            <span>{c.name}</span>
            <small>
              {SPORT_LABEL[c.sport]} · {c.indoor ? 'Indoor' : 'Outdoor'}
            </small>
          </div>
        ))}
        {rows.map((m, r) => (
          <Fragment key={m}>
            <div className="court-grid__time" aria-hidden="true">
              {m % 60 === 0 ? minutesLabel(m) : null}
            </div>
            {courts.map((c, ci) => {
              const courtSlots = slots.get(c.id);
              const slot = courtSlots?.get(m);
              const fits = fitsAt(courtSlots, m);
              const selected = inSelection(selection, c.id, m);
              const isStart = selected && selection?.start === m;
              const state = slot?.state ?? 'closed';
              const canPick = !disabled && state === 'free' && fits.length > 0;
              const isActive = active.r === r && active.c === ci;
              return (
                <div key={c.id} className="court-grid__cell">
                  <button
                    type="button"
                    className="slot"
                    data-cell={`${r}:${ci}`}
                    data-state={state}
                    data-short={state === 'free' && fits.length === 0 ? 'true' : undefined}
                    data-start={isStart ? 'true' : undefined}
                    data-end={
                      selected && selection && m + SLOT_STEP_MIN === selection.start + selection.duration
                        ? 'true'
                        : undefined
                    }
                    tabIndex={isActive ? 0 : -1}
                    aria-pressed={selected}
                    aria-disabled={!canPick && !selected ? true : undefined}
                    aria-label={`${c.name}, ${minutesLabel(m)}, ${selected ? 'in your game' : slotText(slot, fits)}`}
                    onFocus={() => setFocus({ r, c: ci })}
                    onClick={() => {
                      if (canPick || selected) onPick(c, m);
                    }}
                  >
                    {isStart && selection ? (
                      <span className="slot__main">{timeRange(selection.start, selection.duration)}</span>
                    ) : selected ? null : state === 'free' ? (
                      <>
                        <span className="slot__price">{formatIdrShort(slot?.pricePerHour ?? 0)}</span>
                        {slot?.label && courtSlots?.get(m - SLOT_STEP_MIN)?.label !== slot.label ? (
                          <span className="slot__label">{slot.label}</span>
                        ) : null}
                      </>
                    ) : state === 'taken' ? (
                      <span className="slot__muted">Booked</span>
                    ) : null}
                  </button>
                </div>
              );
            })}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

function PhoneTimes({
  courts,
  court,
  rows,
  slots,
  selection,
  disabled,
  onCourt,
  onPick,
}: {
  courts: CourtDto[];
  court: CourtDto;
  rows: number[];
  slots: SlotMap;
  selection: Selection | null;
  disabled: boolean;
  onCourt: (court: CourtDto) => void;
  onPick: (court: CourtDto, start: number) => void;
}) {
  const courtSlots = slots.get(court.id);
  const visible = rows.filter((m) => courtSlots?.get(m)?.state !== 'past');
  return (
    <div className="grid gap-4">
      {courts.length > 1 ? (
        <div className="court-picker" role="group" aria-label="Court">
          {courts.map((c) => (
            <button
              key={c.id}
              type="button"
              className={chip({ size: 'lg' })}
              aria-pressed={c.id === court.id}
              onClick={() => onCourt(c)}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}
      <p className="muted text-sm">
        {court.name} · {SPORT_LABEL[court.sport]} · {court.indoor ? 'Indoor' : 'Outdoor'}
      </p>
      {visible.length === 0 ? (
        <EmptyState boxed>No more start times on this court today. Try another date.</EmptyState>
      ) : (
        <div className="time-list" role="group" aria-label={`Start times on ${court.name}`}>
          {visible.map((m) => {
            const slot = courtSlots?.get(m);
            const fits = fitsAt(courtSlots, m);
            const state = slot?.state ?? 'closed';
            const selected = inSelection(selection, court.id, m);
            const canPick = !disabled && state === 'free' && fits.length > 0;
            return (
              <button
                key={m}
                type="button"
                className="time-chip"
                data-state={canPick || selected ? 'free' : 'taken'}
                aria-pressed={selected}
                aria-label={`${minutesLabel(m)}, ${selected ? 'in your game' : slotText(slot, fits)}`}
                disabled={!canPick && !selected}
                onClick={() => onPick(court, m)}
              >
                <span className="time-chip__time">{minutesLabel(m)}</span>
                <span className="time-chip__sub">
                  {selected
                    ? 'Your game'
                    : state === 'taken'
                      ? 'Booked'
                      : state === 'free' && fits.length
                        ? `${formatIdrShort(slot?.pricePerHour ?? 0)}${slot?.label ? ` · ${slot.label}` : ''}`
                        : state === 'free'
                          ? '30 min only'
                          : 'Closed'}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function GridLegend() {
  return (
    <ul className="grid-legend" aria-label="Legend">
      <li>
        <span className="grid-legend__swatch grid-legend__swatch--free" />
        Free, price per hour
      </li>
      <li>
        <span className="grid-legend__swatch grid-legend__swatch--picked" />
        Your game
      </li>
      <li>
        <span className="grid-legend__swatch grid-legend__swatch--taken" />
        Booked or past
      </li>
    </ul>
  );
}

const SPLITS = [
  { n: 1, label: 'Just me' },
  { n: 2, label: '2 players' },
  { n: 4, label: '4 players' },
] as const;

/**
 * The chosen game, its options and the price. On a wide screen it sits
 * beside the grid; on a phone it is a sticky bar that opens a bottom sheet.
 */
function BookingPanel({
  club,
  date,
  selection,
  fits,
  slots,
  disabled,
  wide,
  onDuration,
  onClose,
  onTaken,
}: {
  club: PublicClub;
  date: string;
  selection: Selection;
  fits: Duration[];
  slots: Map<number, AvailabilitySlot> | undefined;
  disabled: boolean;
  wide: boolean;
  onDuration: (d: Duration) => void;
  onClose: () => void;
  onTaken: () => void;
}) {
  const { court, start, duration } = selection;
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user);
  const me = useMe(signedIn);
  const seats = SEATS_PER_SPORT[court.sport];
  const [split, setSplit] = useState<number>(seats >= 4 ? 4 : 2);
  const [openMatch, setOpenMatch] = useState(false);
  const myLevel = me.data?.level ?? null;
  const [levels, setLevels] = useState<[number, number] | null>(null);
  const range: [number, number] =
    levels ??
    (myLevel != null
      ? [Math.max(LEVEL_MIN, myLevel - 5), Math.min(LEVEL_MAX, myLevel + 5)]
      : [25, 40]);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState(false);

  const base = priceOf(slots, start, duration);
  const discountPct = club.myMembership?.discountPct ?? 0;
  const total = applyDiscount(base, discountPct);
  const shares = splitShares(total, split);
  const mine = shares[0] ?? total;
  const others = shares[1] ?? 0;
  const peakLabels = new Set<string>();
  for (let m = start; m < start + duration; m += SLOT_STEP_MIN) {
    const l = slots?.get(m)?.label;
    if (l) peakLabels.add(l);
  }

  const book = useMutation({
    mutationFn: (body: unknown) =>
      api<CreateBookingResult>(`/api/clubs/${encodeURIComponent(club.slug)}/bookings`, {
        method: 'POST',
        body,
      }),
    onSuccess: (result) => {
      window.location.assign(result.payment.redirectUrl);
    },
    onError: (err) => {
      if (isApiError(err, 'slot_taken')) {
        toast.show('Someone just booked that time. Pick another one.', 'error');
        void qc.invalidateQueries({ queryKey: qk.availability(club.slug, date) });
        setSheet(false);
        onTaken();
        return;
      }
      setError(errorMessage(err));
    },
  });

  function onContinue() {
    setError(null);
    if (!signedIn) {
      navigate(signInHref(`${location.pathname}${location.search}`));
      return;
    }
    const parsed = createBookingSchema.safeParse({
      courtId: court.id,
      date,
      startMin: start,
      durationMin: duration,
      split,
      openMatch:
        openMatch && split > 1
          ? { levelMin: range[0], levelMax: range[1], note: note.trim() || undefined }
          : undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the details and try again.');
      return;
    }
    book.mutate(parsed.data);
  }

  const body = (
    <div className="summary__body">
      <p className="summary__time tabular">{timeRange(start, duration)}</p>

      <div className="field">
        <span className="field__label" id="dur-label">
          Length
        </span>
        <div className="segmented segmented--block" role="group" aria-labelledby="dur-label">
          {DURATIONS_MIN.map((d) => (
            <button
              key={d}
              type="button"
              className="segmented__item"
              aria-pressed={duration === d}
              disabled={!fits.includes(d)}
              onClick={() => onDuration(d)}
            >
              {d} min
            </button>
          ))}
        </div>
        {fits.length < DURATIONS_MIN.length ? (
          <p className="field__hint">Longer games run into a booked or closed time here.</p>
        ) : null}
      </div>

      <div className="field">
        <span className="field__label" id="split-label">
          Who pays
        </span>
        <div className="segmented segmented--block" role="group" aria-labelledby="split-label">
          {SPLITS.filter((s) => s.n <= seats).map((s) => (
            <button
              key={s.n}
              type="button"
              className="segmented__item"
              aria-pressed={split === s.n}
              onClick={() => setSplit(s.n)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="field__hint">
          {split === 1
            ? 'You pay the whole court now.'
            : 'You pay your seat now. Invite the others by link; each pays their own share by QRIS or e-wallet.'}
        </p>
      </div>

      {split > 1 ? (
        <div className="summary__match">
          <Switch
            checked={openMatch}
            onChange={setOpenMatch}
            label="Open the empty seats as an open match"
            detail="Players at your level can find this game on the club page and take a seat."
          />
          {openMatch ? (
            <div className="grid gap-4 pb-4">
              <LevelRange min={range[0]} max={range[1]} onChange={(a, b) => setLevels([a, b])} />
              <div className="field">
                <label className="field__label" htmlFor="match-note">
                  Note for players <small>(optional)</small>
                </label>
                <input
                  id="match-note"
                  className="input"
                  maxLength={120}
                  placeholder="Friendly game, bring a ball"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <dl className="summary__price">
        <div>
          <dt>
            Court, {duration} min{peakLabels.size ? ` (${[...peakLabels].join(', ')})` : ''}
          </dt>
          <dd>{formatIdr(base)}</dd>
        </div>
        {discountPct > 0 ? (
          <div>
            <dt>Member rate, {discountPct}% off</dt>
            <dd>−{formatIdr(base - total)}</dd>
          </div>
        ) : null}
        {split > 1 ? (
          <div>
            <dt>Each other player pays</dt>
            <dd>{formatIdr(others)}</dd>
          </div>
        ) : null}
        <div className="summary__due">
          <dt>{split > 1 ? 'Your share now' : 'You pay now'}</dt>
          <dd>{formatIdr(mine)}</dd>
        </div>
      </dl>

      {error ? <FormError>{error}</FormError> : null}
    </div>
  );

  const foot = (
    <div className="summary__foot">
      <Button variant="primary" size="lg" block onClick={onContinue} pending={book.isPending} disabled={disabled}>
        {disabled ? 'Online booking is off' : signedIn ? `Pay ${formatIdr(mine)}` : 'Sign in to book'}
      </Button>
      <p className="summary__fine">
        The court is held for {club.holdMinutes} minutes while you pay. You can cancel up to{' '}
        {club.cancelHours} {club.cancelHours === 1 ? 'hour' : 'hours'} before the game.
      </p>
    </div>
  );

  const heading = `${court.name} · ${SPORT_LABEL[court.sport]} · ${dateLabel(date)}`;

  if (wide) {
    return (
      <aside className="book__aside summary" aria-labelledby="summary-title">
        <div className="summary__head">
          <div className="grid gap-1">
            <h2 id="summary-title" className="section-title">
              Your game
            </h2>
            <p className="muted text-sm">{heading}</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Clear selection">
            <XIcon />
          </Button>
        </div>
        {body}
        {foot}
      </aside>
    );
  }

  return (
    <>
      <div className="book-bar" role="region" aria-label="Your game">
        <div className="book-bar__inner">
          <button type="button" className="book-bar__clear" onClick={onClose} aria-label="Clear selection">
            <XIcon size={18} />
          </button>
          <div className="book-bar__text">
            <span className="book-bar__time tabular">{timeRange(start, duration)}</span>
            <span className="book-bar__meta">
              {court.name} · {split > 1 ? `your share ${formatIdr(mine)}` : formatIdr(mine)}
            </span>
          </div>
          <Button variant="primary" onClick={() => setSheet(true)}>
            Continue
          </Button>
        </div>
      </div>
      <Dialog
        open={sheet}
        onClose={() => setSheet(false)}
        title="Your game"
        description={heading}
        footer={foot}
        className="dialog--book"
      >
        {body}
      </Dialog>
    </>
  );
}
