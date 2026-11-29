/**
 * Player-facing routes: profile, club pages, availability, booking, split
 * payment, open matches and invites.
 */
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  DEFAULT_HOLD_MIN,
  SEATS_PER_SPORT,
  SPORT_LABEL,
  applyDiscount,
  createBookingSchema,
  dateKeyAt,
  dateLabel,
  isDateKey,
  minutesLabel,
  priceBooking,
  profileSchema,
  splitShares,
  weekdayOf,
  type BookingDto,
  type InviteView,
  type Me,
  type MyClub,
} from '@lob/shared';
import { z } from 'zod';
import { schema } from '../db';
import type { Write } from '../db';
import {
  bookingDto,
  canView,
  cancelBooking,
  checkTime,
  claimSeat,
  dropHold,
  heldCount,
  insertBooking,
  loadBooking,
  openMatches,
  overlappingHold,
  releaseLapsed,
  availability,
} from '../lib/bookings';
import { activeMembership, clubBySlug, clubRules, planState, publicClub } from '../lib/club';
import { body, fail } from '../lib/http';
import { newId } from '../lib/ids';
import { clubAccount, startPayment } from '../lib/payments';
import { limitAction } from '../lib/limits';
import { requireUser } from '../lib/session';
import type { AppContext } from '../types';

const app = new Hono<AppContext>();

/** Unpaid bookings one player may hold at a club at once. */
const MAX_HOLDS = 3;

// ─── Me ────────────────────────────────────────────────────────────────────
async function meDto(c: { var: AppContext['Variables'] }, userId: string): Promise<Me> {
  const u = await c.var.db.query.users.findFirst({ where: eq(schema.users.id, userId) });
  if (!u) return fail(401, 'Sign in again.', 'unauthorized');
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, level: u.level, sport: u.sport };
}

app.get('/me', async (c) => {
  const user = requireUser(c);
  return c.json(await meDto(c, user.id));
});

app.patch('/me', async (c) => {
  const user = requireUser(c);
  const input = await body(c, profileSchema);
  await c.var.db
    .update(schema.users)
    .set({
      ...(input.name !== undefined && { name: input.name }),
      ...(input.phone !== undefined && { phone: input.phone || null }),
      ...(input.level !== undefined && { level: input.level }),
      ...(input.sport !== undefined && { sport: input.sport }),
      updatedAt: new Date(),
    })
    .where(eq(schema.users.id, user.id));
  return c.json(await meDto(c, user.id));
});

app.get('/me/bookings', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  await releaseLapsed(db);
  const mine = await db
    .selectDistinct({ id: schema.bookings.id, startsAt: schema.bookings.startsAt })
    .from(schema.bookings)
    .leftJoin(schema.shares, eq(schema.shares.bookingId, schema.bookings.id))
    .where(
      and(
        or(eq(schema.bookings.hostUserId, user.id), eq(schema.shares.userId, user.id)),
        inArray(schema.bookings.status, ['held', 'confirmed', 'cancelled']),
      ),
    )
    .orderBy(desc(schema.bookings.startsAt))
    .limit(80);
  const loaded = await Promise.all(mine.map((b) => loadBooking(db, b.id)));
  const now = Date.now();
  const dtos = loaded.map((l) => bookingDto(l, user.id));
  return c.json({
    upcoming: dtos.filter((b) => b.endsAt >= now && b.status !== 'cancelled').reverse(),
    past: dtos.filter((b) => b.endsAt < now || b.status === 'cancelled'),
  });
});

app.get('/me/clubs', async (c) => {
  const user = requireUser(c);
  const rows = await c.var.db
    .select({ id: schema.clubs.id, slug: schema.clubs.slug, name: schema.clubs.name, role: schema.clubStaff.role })
    .from(schema.clubStaff)
    .innerJoin(schema.clubs, eq(schema.clubs.id, schema.clubStaff.clubId))
    .where(eq(schema.clubStaff.userId, user.id));
  return c.json(rows satisfies MyClub[]);
});

// ─── Club pages ────────────────────────────────────────────────────────────
app.get('/clubs/:slug', async (c) => {
  const club = await clubBySlug(c.var.db, c.req.param('slug'));
  return c.json(await publicClub(c.var.db, club, c.var.user?.id ?? null));
});

app.get('/clubs/:slug/availability', async (c) => {
  const club = await clubBySlug(c.var.db, c.req.param('slug'));
  const date = c.req.query('date') ?? dateKeyAt(Date.now(), club.utcOffsetMin);
  if (!isDateKey(date)) fail(422, 'Use a date like 2026-12-06.', 'invalid');
  return c.json(await availability(c.var.db, club, date));
});

app.get('/clubs/:slug/matches', async (c) => {
  const club = await clubBySlug(c.var.db, c.req.param('slug'));
  return c.json(await openMatches(c.var.db, club, c.var.user?.id ?? null));
});

app.post('/clubs/:slug/bookings', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  await limitAction(c.env, user.id);
  const input = await body(c, createBookingSchema);
  const club = await clubBySlug(db, c.req.param('slug'));
  if (!planState(club).active) fail(403, 'This club is not taking online bookings right now.', 'club_inactive');
  if (!isDateKey(input.date)) fail(422, 'Use a date like 2026-12-06.', 'invalid');
  const account = await clubAccount(c.env, club);
  const court = await db.query.courts.findFirst({ where: eq(schema.courts.id, input.courtId) });
  if (!court || court.clubId !== club.id || !court.active) fail(404, 'Court not found.', 'not_found');
  const seats = SEATS_PER_SPORT[court!.sport];
  if (input.split > seats) fail(422, `${SPORT_LABEL[court!.sport]} is played ${seats} to a court.`, 'invalid_split');
  if (input.openMatch && input.split < 2) fail(422, 'An open match needs at least one seat to fill.', 'invalid');

  const membership = await activeMembership(db, club.id, user.id);
  const windowDays = Math.max(club.bookingWindowDays, membership?.bookingWindowDays ?? 0);
  const { startsAt, endsAt } = checkTime(club, input.date, input.startMin, input.durationMin, windowDays);
  await releaseLapsed(db, club.id);
  // A second tap on Book, or a back-button retry, should land on the first
  // hold rather than read as someone else taking the court.
  if (await overlappingHold(db, user.id, court!.id, startsAt, endsAt)) {
    fail(409, 'You already have this time on hold. Pay for it from My bookings, or wait for the hold to lapse.', 'already_held');
  }
  // Holds cost nothing for a few minutes, so cap how many one player keeps.
  if ((await heldCount(db, user.id, club.id)) >= MAX_HOLDS) {
    fail(409, `You have ${MAX_HOLDS} unpaid bookings here. Pay for one or let it lapse first.`, 'too_many_holds');
  }

  const rules = await clubRules(db, club.id);
  const fullPrice = priceBooking({
    courtId: court!.id,
    basePricePerHour: court!.basePricePerHour,
    rules,
    weekday: weekdayOf(input.date),
    startMin: input.startMin,
    durationMin: input.durationMin,
  });
  const total = applyDiscount(fullPrice, membership?.discountPct ?? 0);
  const amounts = splitShares(total, input.split);
  const now = Date.now();
  const holdMin = club.holdMinutes || DEFAULT_HOLD_MIN;
  const bookingId = newId();
  const hostShareId = newId();

  const extra: Write[] = [
    db.insert(schema.shares).values(
      amounts.map((amountIdr, i) => ({
        id: i === 0 ? hostShareId : newId(),
        bookingId,
        seat: i + 1,
        userId: i === 0 ? user.id : null,
        name: i === 0 ? user.name : null,
        amountIdr,
        status: 'pending' as const,
      })),
    ),
  ];
  if (input.openMatch) {
    extra.push(
      db.insert(schema.matches).values({
        id: newId(),
        bookingId,
        clubId: club.id,
        levelMin: input.openMatch.levelMin,
        levelMax: input.openMatch.levelMax,
        note: input.openMatch.note || null,
        status: 'open',
        startsAt,
      }),
    );
  }
  await insertBooking(
    db,
    {
      id: bookingId,
      clubId: club.id,
      courtId: court!.id,
      hostUserId: user.id,
      hostName: user.name,
      startsAt,
      endsAt,
      status: 'held',
      source: 'online',
      totalIdr: total,
      split: input.split,
      holdExpiresAt: now + holdMin * 60_000,
      inviteCode: newId(10),
      createdAt: now,
    },
    extra,
  );

  const payment = await startPayment(db, c.env, {
    account,
    kind: 'share',
    refId: hostShareId,
    clubId: club.id,
    user,
    amountIdr: amounts[0]!,
    description: `${court!.name} ${dateLabel(input.date)} ${minutesLabel(input.startMin)}`,
    returnTo: `/bookings/${bookingId}`,
    expiryMinutes: holdMin,
  }).catch(async (err: unknown) => {
    // No payment page means nobody can pay for the hold: free the court now
    // instead of in fifteen minutes.
    await dropHold(db, bookingId);
    throw err;
  });
  const booking = bookingDto(await loadBooking(db, bookingId), user.id);
  return c.json({ booking, payment }, 201);
});

app.post('/clubs/:slug/memberships', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  await limitAction(c.env, user.id);
  const { planId } = await body(c, z.object({ planId: z.string().min(1) }));
  const club = await clubBySlug(db, c.req.param('slug'));
  const plan = await db.query.membershipPlans.findFirst({ where: eq(schema.membershipPlans.id, planId) });
  if (!plan || plan.clubId !== club.id || !plan.active) fail(404, 'Membership not found.', 'not_found');
  if (!planState(club).active) fail(403, 'This club is not taking online payments right now.', 'club_inactive');
  const account = await clubAccount(c.env, club);
  const id = newId();
  await db.insert(schema.memberships).values({
    id,
    planId: plan!.id,
    clubId: club.id,
    userId: user.id,
    status: 'pending',
    createdAt: Date.now(),
  });
  const payment = await startPayment(db, c.env, {
    account,
    kind: 'membership',
    refId: id,
    clubId: club.id,
    user,
    amountIdr: plan!.priceIdr,
    description: `${club.name} ${plan!.name} membership`,
    returnTo: `/c/${club.slug}?tab=memberships`,
    expiryMinutes: 60,
  });
  return c.json(payment, 201);
});

// ─── Bookings and shares ───────────────────────────────────────────────────
async function isStaff(c: { var: AppContext['Variables'] }, clubId: string, userId: string) {
  const row = await c.var.db.query.clubStaff.findFirst({
    where: and(eq(schema.clubStaff.clubId, clubId), eq(schema.clubStaff.userId, userId)),
  });
  return Boolean(row);
}

app.get('/bookings/:id', async (c) => {
  const user = requireUser(c);
  const loaded = await loadBooking(c.var.db, c.req.param('id'));
  const staff = await isStaff(c, loaded.club.id, user.id);
  if (!canView(loaded, user.id) && !staff) fail(404, 'Booking not found.', 'not_found');
  return c.json(bookingDto(loaded, user.id, staff));
});

app.post('/bookings/:id/cancel', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  const loaded = await loadBooking(db, c.req.param('id'));
  if (loaded.booking.hostUserId !== user.id) fail(403, 'Only the player who booked can cancel.', 'forbidden');
  const hoursLeft = (loaded.booking.startsAt - Date.now()) / 3_600_000;
  if (loaded.booking.status === 'confirmed' && hoursLeft < loaded.club.cancelHours) {
    fail(409, `This club takes cancellations up to ${loaded.club.cancelHours} hours before the game. Message the club.`, 'too_late');
  }
  await cancelBooking(db, loaded.booking);
  return c.json(bookingDto(await loadBooking(db, loaded.booking.id), user.id));
});

app.post('/shares/:id/pay', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  await limitAction(c.env, user.id);
  const share = await db.query.shares.findFirst({ where: eq(schema.shares.id, c.req.param('id')) });
  if (!share || share.userId !== user.id) fail(404, 'Seat not found.', 'not_found');
  if (share!.status !== 'pending') fail(409, 'This seat is already settled.', 'settled');
  const loaded = await loadBooking(db, share!.bookingId);
  if (loaded.booking.status === 'cancelled') fail(409, 'This game was cancelled.', 'cancelled');
  if (loaded.booking.status === 'expired') fail(409, 'The hold on this booking ran out. Book the time again.', 'expired');
  if (loaded.booking.endsAt < Date.now()) fail(409, 'This game is over. Settle up with the club.', 'past');
  const account = await clubAccount(c.env, loaded.club);
  if (share!.seat > 1) {
    // Paying restarts the seat's hold, so a slow payment page does not lose it.
    await db.update(schema.shares).set({ claimedAt: Date.now() }).where(eq(schema.shares.id, share!.id));
  }
  const payment = await startPayment(db, c.env, {
    account,
    kind: 'share',
    refId: share!.id,
    clubId: loaded.club.id,
    user,
    amountIdr: share!.amountIdr,
    description: `${loaded.court.name} seat ${share!.seat}`,
    returnTo: `/bookings/${loaded.booking.id}`,
    expiryMinutes: loaded.club.holdMinutes,
  });
  return c.json(payment, 201);
});

// ─── Open matches ──────────────────────────────────────────────────────────
async function joinBooking(
  c: Parameters<typeof requireUser>[0],
  bookingId: string,
  opts: { checkLevel?: { min: number; max: number } },
): Promise<{ booking: BookingDto; payment: Awaited<ReturnType<typeof startPayment>> }> {
  const user = requireUser(c);
  const db = c.var.db;
  await limitAction(c.env, user.id);
  await releaseLapsed(db);
  const loaded = await loadBooking(db, bookingId);
  if (!['held', 'confirmed'].includes(loaded.booking.status) || loaded.booking.startsAt < Date.now()) {
    fail(409, 'This game is no longer open.', 'closed');
  }
  if (loaded.shares.some((s) => s.userId === user.id)) fail(409, 'You are already in this game.', 'already_joined');
  if (opts.checkLevel) {
    const me = await db.query.users.findFirst({ where: eq(schema.users.id, user.id) });
    const level = me?.level;
    if (level != null && (level < opts.checkLevel.min || level > opts.checkLevel.max)) {
      fail(403, 'Your level is outside the range the host set for this match.', 'level');
    }
  }
  const account = await clubAccount(c.env, loaded.club);
  const seat = await claimSeat(db, bookingId, user);
  const payment = await startPayment(db, c.env, {
    account,
    kind: 'share',
    refId: seat.id,
    clubId: loaded.club.id,
    user,
    amountIdr: seat.amountIdr,
    description: `${loaded.court.name} seat ${seat.seat}`,
    returnTo: `/bookings/${bookingId}`,
    expiryMinutes: loaded.club.holdMinutes,
  }).catch(async (err: unknown) => {
    // Give the seat straight back when no payment page could open.
    await db
      .update(schema.shares)
      .set({ userId: null, name: null, claimedAt: null })
      .where(and(eq(schema.shares.id, seat.id), eq(schema.shares.userId, user.id), eq(schema.shares.status, 'pending')));
    throw err;
  });
  return { booking: bookingDto(await loadBooking(db, bookingId), user.id), payment };
}

app.post('/matches/:id/join', async (c) => {
  const match = await c.var.db.query.matches.findFirst({ where: eq(schema.matches.id, c.req.param('id')) });
  if (!match || match.status !== 'open') fail(404, 'This match is no longer open.', 'not_found');
  const result = await joinBooking(c, match!.bookingId, { checkLevel: { min: match!.levelMin, max: match!.levelMax } });
  return c.json(result, 201);
});

app.post('/matches/:id/leave', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  const match = await db.query.matches.findFirst({ where: eq(schema.matches.id, c.req.param('id')) });
  if (!match) fail(404, 'Match not found.', 'not_found');
  const share = await db.query.shares.findFirst({
    where: and(eq(schema.shares.bookingId, match!.bookingId), eq(schema.shares.userId, user.id)),
  });
  if (!share || share.seat === 1) fail(409, 'The host cancels the booking instead.', 'host');
  if (share!.status !== 'pending') fail(409, 'Paid seats are refunded by the club. Message the club.', 'paid');
  await db
    .update(schema.shares)
    .set({ userId: null, name: null, claimedAt: null })
    .where(and(eq(schema.shares.id, share!.id), eq(schema.shares.status, 'pending')));
  return c.json(bookingDto(await loadBooking(db, match!.bookingId), user.id));
});

// ─── Invites (private split) ───────────────────────────────────────────────
async function loadInvite(c: { var: AppContext['Variables'] }, bookingId: string, code: string) {
  const loaded = await loadBooking(c.var.db, bookingId);
  if (loaded.booking.inviteCode !== code) fail(404, 'This invite link is not valid.', 'not_found');
  return loaded;
}

app.get('/invites/:bookingId/:code', async (c) => {
  await releaseLapsed(c.var.db);
  const loaded = await loadInvite(c, c.req.param('bookingId'), c.req.param('code'));
  const viewer = c.var.user?.id ?? null;
  const dto = bookingDto(loaded, viewer);
  const open = loaded.shares.filter((s) => s.userId === null && s.status === 'pending');
  const { inviteCode: _drop, ...rest } = dto;
  const view: InviteView = {
    booking: rest,
    seatsOpen: open.length,
    sharePriceIdr: open[0]?.amountIdr ?? 0,
    joined: viewer !== null && loaded.shares.some((s) => s.userId === viewer),
  };
  return c.json(view);
});

app.post('/invites/:bookingId/:code/join', async (c) => {
  const loaded = await loadInvite(c, c.req.param('bookingId'), c.req.param('code'));
  return c.json(await joinBooking(c, loaded.booking.id, {}), 201);
});

export default app;
