import { and, asc, eq, gt, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import {
  SLOT_STEP_MIN,
  dateKeyAt,
  dayStartUtc,
  localMinutes,
  ruleFor,
  weekdayOf,
  type Availability,
  type AvailabilitySlot,
  type BookingDto,
  type DateKey,
  type MatchSummary,
  type OpenMatchDto,
  type ShareDto,
} from '@lob/shared';
import type { Db, Write } from '../db';
import { isUniqueViolation, schema } from '../db';
import type { ClubRow } from './club';
import { clubCourts, clubRules } from './club';
import { fail } from './http';
import { newId } from './ids';

const MIN = 60_000;

type BookingRow = typeof schema.bookings.$inferSelect;
type ShareRow = typeof schema.shares.$inferSelect;
type MatchRow = typeof schema.matches.$inferSelect;

/**
 * Frees places nobody paid for: held bookings past their hold time expire
 * (their slots are released and pending shares voided), and seats a player
 * claimed but did not pay for go back to the pool. Runs lazily before reads
 * and writes that depend on it, and on the cron.
 */
export async function releaseLapsed(db: Db, clubId?: string, now = Date.now()) {
  const lapsed = await db
    .select({ id: schema.bookings.id })
    .from(schema.bookings)
    .where(
      and(
        eq(schema.bookings.status, 'held'),
        lt(schema.bookings.holdExpiresAt, now),
        clubId ? eq(schema.bookings.clubId, clubId) : undefined,
      ),
    )
    .limit(200);
  if (lapsed.length) {
    const ids = lapsed.map((b) => b.id);
    await db.batch([
      db.delete(schema.bookingSlots).where(inArray(schema.bookingSlots.bookingId, ids)),
      db
        .update(schema.bookings)
        .set({ status: 'expired' })
        .where(and(inArray(schema.bookings.id, ids), eq(schema.bookings.status, 'held'))),
      db
        .update(schema.shares)
        .set({ status: 'void' })
        .where(and(inArray(schema.shares.bookingId, ids), eq(schema.shares.status, 'pending'))),
      db
        .update(schema.matches)
        .set({ status: 'cancelled' })
        .where(inArray(schema.matches.bookingId, ids)),
    ]);
  }
  // Unpaid seat claims older than the club's hold time.
  await db.run(sql`
    UPDATE shares SET user_id = NULL, name = NULL, claimed_at = NULL
    WHERE status = 'pending' AND seat > 1 AND claimed_at IS NOT NULL
      AND claimed_at < ${now} - 60000 * (
        SELECT c.hold_minutes FROM bookings b JOIN clubs c ON c.id = b.club_id
        WHERE b.id = shares.booking_id
      )
      ${clubId ? sql`AND booking_id IN (SELECT id FROM bookings WHERE club_id = ${clubId})` : sql``}
  `);
}

/** Every half hour a booking covers, as instants. */
export function slotStarts(startsAt: number, endsAt: number): number[] {
  const out: number[] = [];
  for (let t = startsAt; t < endsAt; t += SLOT_STEP_MIN * MIN) out.push(t);
  return out;
}

export async function availability(db: Db, club: ClubRow, date: DateKey, now = Date.now()): Promise<Availability> {
  await releaseLapsed(db, club.id, now);
  const [courts, rules] = await Promise.all([clubCourts(db, club.id), clubRules(db, club.id)]);
  const dayStart = dayStartUtc(date, club.utcOffsetMin);
  const dayEnd = dayStart + 24 * 60 * MIN;
  const taken = await db
    .select({ courtId: schema.bookingSlots.courtId, slotStart: schema.bookingSlots.slotStart })
    .from(schema.bookingSlots)
    .innerJoin(schema.courts, eq(schema.courts.id, schema.bookingSlots.courtId))
    .where(
      and(
        eq(schema.courts.clubId, club.id),
        gte(schema.bookingSlots.slotStart, dayStart),
        lt(schema.bookingSlots.slotStart, dayEnd),
      ),
    );
  const takenSet = new Set(taken.map((t) => `${t.courtId}:${t.slotStart}`));
  // Hours can change after games were booked. Those games stay, so the grid
  // stretches to show them as taken, and the time outside the new hours that
  // nobody booked reads as closed.
  const takenMins = taken.map((t) => Math.round((t.slotStart - dayStart) / MIN));
  const { from, to } = gridRange(club.openMin, club.closeMin, takenMins);
  const weekday = weekdayOf(date);
  return {
    date,
    courts: courts.map((court) => {
      const slots: AvailabilitySlot[] = [];
      for (let m = from; m < to; m += SLOT_STEP_MIN) {
        const at = dayStart + m * MIN;
        const rule = ruleFor(rules, court.id, weekday, m);
        const open = m >= club.openMin && m < club.closeMin;
        slots.push({
          startMin: m,
          state: takenSet.has(`${court.id}:${at}`)
            ? at < now
              ? 'past'
              : 'taken'
            : !open
              ? 'closed'
              : at < now
                ? 'past'
                : 'free',
          pricePerHour: rule?.pricePerHour ?? court.basePricePerHour,
          label: rule?.label ?? null,
        });
      }
      return { courtId: court.id, slots };
    }),
  };
}

/**
 * The half hours a day's grid covers: the opening hours, widened to any
 * booked slot outside them, kept on the 30-minute grid within the day.
 */
export function gridRange(openMin: number, closeMin: number, takenMins: number[]) {
  let from = Math.max(0, Math.min(openMin, closeMin));
  let to = Math.min(24 * 60, Math.max(openMin, closeMin));
  for (const m of takenMins) {
    if (m < 0 || m >= 24 * 60) continue;
    const slot = m - (m % SLOT_STEP_MIN);
    from = Math.min(from, slot);
    to = Math.max(to, slot + SLOT_STEP_MIN);
  }
  return { from: from - (from % SLOT_STEP_MIN), to };
}

/**
 * Writes a booking with its slots (and any extra rows) in one atomic batch.
 * A slot already held by another live booking fails the whole batch.
 */
export async function insertBooking(db: Db, booking: typeof schema.bookings.$inferInsert, extra: Write[]) {
  const slots = slotStarts(booking.startsAt, booking.endsAt).map((slotStart) => ({
    bookingId: booking.id,
    courtId: booking.courtId,
    slotStart,
  }));
  try {
    await db.batch([
      db.insert(schema.bookings).values(booking),
      db.insert(schema.bookingSlots).values(slots),
      ...extra,
    ] as [Write, ...Write[]]);
  } catch (err) {
    if (isUniqueViolation(err, 'booking_slots')) {
      fail(409, 'Someone just took part of that time. Pick another slot.', 'slot_taken');
    }
    throw err;
  }
}

/** Checks a requested time against the club's hours and booking window. */
export function checkTime(
  club: ClubRow,
  date: DateKey,
  startMin: number,
  durationMin: number,
  windowDays: number,
  now = Date.now(),
) {
  if (!Number.isInteger(startMin) || startMin % SLOT_STEP_MIN !== 0) fail(422, 'Start on the hour or half hour.', 'invalid_time');
  if (!Number.isInteger(durationMin) || durationMin <= 0 || durationMin % SLOT_STEP_MIN !== 0) {
    fail(422, 'Book in steps of 30 minutes.', 'invalid_time');
  }
  if (startMin < club.openMin || startMin + durationMin > club.closeMin) {
    fail(422, 'That time is outside the club’s opening hours.', 'closed');
  }
  const startsAt = dayStartUtc(date, club.utcOffsetMin) + startMin * MIN;
  if (startsAt < now) fail(422, 'That time has already passed.', 'past');
  const today = dateKeyAt(now, club.utcOffsetMin);
  const lastDay = dayStartUtc(today, club.utcOffsetMin) + (windowDays + 1) * 24 * 60 * MIN;
  if (startsAt >= lastDay) fail(422, `Bookings open ${windowDays} days ahead.`, 'too_far');
  return { startsAt, endsAt: startsAt + durationMin * MIN };
}

function matchSummary(match: MatchRow | undefined, shares: ShareRow[]): MatchSummary | null {
  if (!match) return null;
  const seatsOpen = shares.filter((s) => s.userId === null && s.status === 'pending').length;
  return {
    id: match.id,
    levelMin: match.levelMin,
    levelMax: match.levelMax,
    note: match.note,
    seatsOpen,
    status: match.status === 'cancelled' ? 'cancelled' : seatsOpen === 0 ? 'full' : 'open',
  };
}

export const paidOf = (shares: ShareRow[]) =>
  shares.filter((s) => s.status === 'paid').reduce((sum, s) => sum + s.amountIdr, 0);

export async function loadBooking(db: Db, id: string) {
  const booking = await db.query.bookings.findFirst({ where: eq(schema.bookings.id, id) });
  if (!booking) return fail(404, 'Booking not found.', 'not_found');
  const [club, court, shares, match] = await Promise.all([
    db.query.clubs.findFirst({ where: eq(schema.clubs.id, booking.clubId) }),
    db.query.courts.findFirst({ where: eq(schema.courts.id, booking.courtId) }),
    db.select().from(schema.shares).where(eq(schema.shares.bookingId, id)).orderBy(asc(schema.shares.seat)),
    db.query.matches.findFirst({ where: eq(schema.matches.bookingId, id) }),
  ]);
  if (!club || !court) return fail(404, 'Booking not found.', 'not_found');
  return { booking, club, court, shares, match };
}

export type LoadedBooking = Awaited<ReturnType<typeof loadBooking>>;

export function bookingDto(loaded: LoadedBooking, viewerId: string | null, staff = false): BookingDto {
  const { booking, club, court, shares, match } = loaded;
  const isHost = viewerId !== null && booking.hostUserId === viewerId;
  const startMin = localMinutes(booking.startsAt, club.utcOffsetMin);
  return {
    id: booking.id,
    clubId: club.id,
    clubSlug: club.slug,
    clubName: club.name,
    clubAddress: club.address,
    cancelHours: club.cancelHours,
    courtId: court.id,
    courtName: court.name,
    sport: court.sport,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    date: dateKeyAt(booking.startsAt, club.utcOffsetMin),
    startMin,
    durationMin: Math.round((booking.endsAt - booking.startsAt) / MIN),
    status: booking.status,
    source: booking.source,
    totalIdr: booking.totalIdr,
    paidIdr: paidOf(shares),
    holdExpiresAt: booking.status === 'held' ? booking.holdExpiresAt : null,
    hostName: booking.hostName,
    isHost,
    inviteCode: isHost || staff ? booking.inviteCode : null,
    note: booking.note,
    shares: shares.map(
      (s): ShareDto => ({
        id: s.id,
        seat: s.seat,
        userId: s.userId,
        name: s.name,
        amountIdr: s.amountIdr,
        status: s.status,
        isMine: viewerId !== null && s.userId === viewerId,
      }),
    ),
    match: matchSummary(match, shares),
  };
}

/** True when the viewer may see the booking: a player in it, or club staff. */
export function canView(loaded: LoadedBooking, userId: string): boolean {
  return loaded.booking.hostUserId === userId || loaded.shares.some((s) => s.userId === userId);
}

export async function openMatches(db: Db, club: ClubRow, viewerId: string | null, now = Date.now()): Promise<OpenMatchDto[]> {
  await releaseLapsed(db, club.id, now);
  const rows = await db
    .select({ match: schema.matches, booking: schema.bookings, court: schema.courts })
    .from(schema.matches)
    .innerJoin(schema.bookings, eq(schema.bookings.id, schema.matches.bookingId))
    .innerJoin(schema.courts, eq(schema.courts.id, schema.bookings.courtId))
    .where(
      and(
        eq(schema.matches.clubId, club.id),
        eq(schema.matches.status, 'open'),
        gte(schema.matches.startsAt, now),
        inArray(schema.bookings.status, ['held', 'confirmed']),
      ),
    )
    .orderBy(asc(schema.matches.startsAt))
    .limit(60);
  if (!rows.length) return [];
  const allShares = await db
    .select({ share: schema.shares, level: schema.users.level })
    .from(schema.shares)
    .leftJoin(schema.users, eq(schema.users.id, schema.shares.userId))
    .where(inArray(schema.shares.bookingId, rows.map((r) => r.booking.id)))
    .orderBy(asc(schema.shares.seat));
  return rows
    .map(({ match, booking, court }) => {
      const mine = allShares.filter((s) => s.share.bookingId === booking.id);
      const open = mine.filter((s) => s.share.userId === null && s.share.status === 'pending');
      return {
        id: match.id,
        bookingId: booking.id,
        courtName: court.name,
        sport: court.sport,
        date: dateKeyAt(booking.startsAt, club.utcOffsetMin),
        startMin: localMinutes(booking.startsAt, club.utcOffsetMin),
        durationMin: Math.round((booking.endsAt - booking.startsAt) / MIN),
        startsAt: booking.startsAt,
        levelMin: match.levelMin,
        levelMax: match.levelMax,
        note: match.note,
        seats: mine.length,
        seatsOpen: open.length,
        sharePriceIdr: open[0]?.share.amountIdr ?? mine[mine.length - 1]?.share.amountIdr ?? 0,
        players: mine
          .filter((s) => s.share.userId !== null)
          .map((s) => ({ name: firstName(s.share.name), level: s.level ?? null })),
        joined: viewerId !== null && mine.some((s) => s.share.userId === viewerId),
      };
    })
    .filter((m) => m.seatsOpen > 0 || m.joined);
}

/** Only first names are shown to other players. */
export function firstName(name: string | null): string {
  return (name ?? 'Player').trim().split(/\s+/)[0] ?? 'Player';
}

/**
 * Claims the lowest open seat of a booking for a player. The conditional
 * update is the lock: two players racing for the last seat cannot both get it.
 */
export async function claimSeat(db: Db, bookingId: string, user: { id: string; name: string }, now = Date.now()) {
  const claimed = await db
    .update(schema.shares)
    .set({ userId: user.id, name: user.name, claimedAt: now })
    .where(
      and(
        eq(schema.shares.id, sql`(SELECT id FROM shares WHERE booking_id = ${bookingId} AND user_id IS NULL AND status = 'pending' ORDER BY seat LIMIT 1)`),
        isNull(schema.shares.userId),
      ),
    )
    .returning();
  return claimed[0] ?? fail(409, 'All seats in this game are taken.', 'full');
}

/**
 * Cancels a booking: frees the court, voids unpaid shares, and flags paid
 * ones for refund, both on the seat and on the payment that paid it. A seat
 * paid at the desk has no payment order, so one is recorded here as cash
 * owed back. The online orders are flagged by a subquery inside the same
 * batch, so a payment landing mid-cancel is either flagged here or caught by
 * `settleShare` afterwards.
 */
export async function cancelBooking(db: Db, booking: BookingRow, now = Date.now()) {
  if (booking.status === 'cancelled' || booking.status === 'expired') return;
  const paid = await db
    .select()
    .from(schema.shares)
    .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'paid')));
  const online = paid.length
    ? await db
        .select({ refId: schema.paymentOrders.refId })
        .from(schema.paymentOrders)
        .where(
          and(
            eq(schema.paymentOrders.kind, 'share'),
            eq(schema.paymentOrders.status, 'paid'),
            inArray(schema.paymentOrders.refId, paid.map((s) => s.id)),
          ),
        )
    : [];
  const viaOrder = new Set(online.map((o) => o.refId));
  const atDesk = paid.filter((s) => !viaOrder.has(s.id));

  const writes: Write[] = [
    db.delete(schema.bookingSlots).where(eq(schema.bookingSlots.bookingId, booking.id)),
    db.update(schema.bookings).set({ status: 'cancelled', holdExpiresAt: null }).where(eq(schema.bookings.id, booking.id)),
    db
      .update(schema.paymentOrders)
      .set({ refundStatus: 'due', refundReason: 'cancelled' })
      .where(
        and(
          eq(schema.paymentOrders.kind, 'share'),
          eq(schema.paymentOrders.status, 'paid'),
          isNull(schema.paymentOrders.refundStatus),
          inArray(
            schema.paymentOrders.refId,
            db
              .select({ id: schema.shares.id })
              .from(schema.shares)
              .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'paid'))),
          ),
        ),
      ),
    db
      .update(schema.shares)
      .set({ status: 'refund_due' })
      .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'paid'))),
    db
      .update(schema.shares)
      .set({ status: 'void' })
      .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'pending'))),
    db.update(schema.matches).set({ status: 'cancelled' }).where(eq(schema.matches.bookingId, booking.id)),
  ];
  if (atDesk.length) {
    writes.push(
      db.insert(schema.paymentOrders).values(
        atDesk.map((s) => ({
          id: `c_${s.id}_${newId(6)}`,
          kind: 'share' as const,
          refId: s.id,
          clubId: booking.clubId,
          userId: s.userId,
          amountIdr: s.amountIdr,
          description: `Seat ${s.seat}, paid at the desk`,
          status: 'paid' as const,
          provider: 'cash' as const,
          returnTo: `/bookings/${booking.id}`,
          createdAt: now,
          paidAt: s.paidAt ?? now,
          refundStatus: 'due' as const,
          refundReason: 'cancelled' as const,
        })),
      ),
    );
  }
  await db.batch(writes as [Write, ...Write[]]);
}

/** A live hold by this player on this court that overlaps [startsAt, endsAt). */
export async function overlappingHold(db: Db, userId: string, courtId: string, startsAt: number, endsAt: number) {
  return db.query.bookings.findFirst({
    where: and(
      eq(schema.bookings.hostUserId, userId),
      eq(schema.bookings.courtId, courtId),
      eq(schema.bookings.status, 'held'),
      lt(schema.bookings.startsAt, endsAt),
      gt(schema.bookings.endsAt, startsAt),
    ),
  });
}

/** How many unpaid holds a player has at a club right now. */
export async function heldCount(db: Db, userId: string, clubId: string) {
  const [row] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.bookings)
    .where(
      and(
        eq(schema.bookings.hostUserId, userId),
        eq(schema.bookings.clubId, clubId),
        eq(schema.bookings.status, 'held'),
      ),
    );
  return Number(row?.n ?? 0);
}

/** Frees a booking whose first payment never started, so it does not sit on the court. */
export async function dropHold(db: Db, bookingId: string) {
  await db.batch([
    db.delete(schema.bookingSlots).where(eq(schema.bookingSlots.bookingId, bookingId)),
    db
      .update(schema.bookings)
      .set({ status: 'expired' })
      .where(and(eq(schema.bookings.id, bookingId), eq(schema.bookings.status, 'held'))),
    db
      .update(schema.shares)
      .set({ status: 'void' })
      .where(and(eq(schema.shares.bookingId, bookingId), eq(schema.shares.status, 'pending'))),
    db.update(schema.matches).set({ status: 'cancelled' }).where(eq(schema.matches.bookingId, bookingId)),
  ]);
}

/** Bookings of a club that start within [from, to). */
export async function bookingsBetween(db: Db, clubId: string, from: number, to: number) {
  return db
    .select()
    .from(schema.bookings)
    .where(
      and(
        eq(schema.bookings.clubId, clubId),
        gte(schema.bookings.startsAt, from),
        lt(schema.bookings.startsAt, to),
        ne(schema.bookings.status, 'expired'),
      ),
    )
    .orderBy(asc(schema.bookings.startsAt));
}
