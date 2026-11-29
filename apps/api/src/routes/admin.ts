/**
 * Club admin: the day sheet, courts, pricing, walk-ins, memberships,
 * settings and Lob's own subscription. Every route checks the caller runs
 * the club.
 */
import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import {
  PLANS,
  TRIAL_DAYS,
  WEEKDAYS,
  WEEKEND,
  addDays,
  adminBookingSchema,
  billingCheckoutSchema,
  courtLimit,
  courtSchema,
  createClubSchema,
  dateKeyAt,
  dayStartUtc,
  isDateKey,
  membershipPlanSchema,
  planPrice,
  priceBooking,
  priceRulesSchema,
  slugify,
  updateClubSchema,
  weekdayOf,
  type AdminBookingRow,
  type BillingOrderDto,
  type ClubOverview,
  type MemberRow,
  type MyClub,
  type PlanId,
  type PriceRuleDto,
  type RefundRow,
} from '@lob/shared';
import type { Db, Write } from '../db';
import { schema } from '../db';
import {
  bookingDto,
  bookingsBetween,
  cancelBooking,
  checkTime,
  insertBooking,
  loadBooking,
  paidOf,
  releaseLapsed,
} from '../lib/bookings';
import { clubById, clubCourts, clubRules, courtDto, planDto, planState, publicClub, requireStaff, type ClubRow } from '../lib/club';
import { seal } from '../lib/crypto';
import { body, fail } from '../lib/http';
import { newId } from '../lib/ids';
import { clubPaymentsMode, platformAccount, startPayment } from '../lib/payments';
import { limitAction } from '../lib/limits';
import { requireUser } from '../lib/session';
import type { AppContext, Bindings } from '../types';

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

export const createClub = new Hono<AppContext>();

createClub.post('/clubs', async (c) => {
  const user = requireUser(c);
  const db = c.var.db;
  const input = await body(c, createClubSchema);
  const base = slugify(`${input.name} ${input.city}`) || 'club';
  const taken = await db.query.clubs.findFirst({ where: eq(schema.clubs.slug, base) });
  const slug = taken ? `${base}-${newId(4).toLowerCase()}` : base;
  const now = Date.now();
  const clubId = newId();
  const sports = input.sports;
  const courtRows = Array.from({ length: input.courtCount }, (_, i) => {
    const sport = sports[i % sports.length]!;
    return {
      id: newId(),
      clubId,
      name: `Court ${i + 1}`,
      sport,
      indoor: true,
      basePricePerHour: input.basePricePerHour,
      active: true,
      sort: i,
    };
  });
  // A sensible starting price sheet the owner can edit: peak evenings and
  // weekend mornings at +40%, rounded to Rp 5,000.
  const peak = Math.round((input.basePricePerHour * 1.4) / 5000) * 5000;
  await db.batch([
    db.insert(schema.clubs).values({
      id: clubId,
      slug,
      name: input.name,
      city: input.city,
      whatsapp: input.whatsapp || null,
      plan: 'trial',
      planUntil: now + TRIAL_DAYS * DAY,
      createdAt: now,
    }),
    db.insert(schema.clubStaff).values({ clubId, userId: user.id, role: 'owner' }),
    db.insert(schema.courts).values(courtRows),
    db.insert(schema.priceRules).values([
      { id: newId(), clubId, courtId: null, days: WEEKDAYS, startMin: 17 * 60, endMin: 22 * 60, pricePerHour: peak, label: 'Peak', sort: 0 },
      { id: newId(), clubId, courtId: null, days: WEEKEND, startMin: 7 * 60, endMin: 12 * 60, pricePerHour: peak, label: 'Weekend', sort: 1 },
    ]),
  ]);
  const result: MyClub = { id: clubId, slug, name: input.name, role: 'owner' };
  return c.json(result, 201);
});

const admin = new Hono<AppContext>();

// Every admin route: signed in and on the club's staff.
admin.use('*', async (c, next) => {
  const user = requireUser(c);
  const clubId = c.req.param('clubId');
  if (!clubId) fail(404, 'Club not found.', 'not_found');
  await requireStaff(c.var.db, clubId!, user.id);
  await next();
});

async function adminClub(db: Db, env: Bindings, club: ClubRow) {
  return {
    ...(await publicClub(db, club, null)),
    plan: planState(club),
    holdMinutes: club.holdMinutes,
    paymentsConfigured: Boolean(club.midtransServerKeyEnc),
    paymentsMode: clubPaymentsMode(env, club),
    midtransClientKey: club.midtransClientKey,
  } satisfies ClubOverview['club'];
}

admin.get('/overview', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const date = c.req.query('date') ?? dateKeyAt(Date.now(), club.utcOffsetMin);
  if (!isDateKey(date)) fail(422, 'Use a date like 2026-12-06.', 'invalid');
  await releaseLapsed(db, club.id);

  const weekStart = addDays(date, -6);
  const from = dayStartUtc(weekStart, club.utcOffsetMin);
  const to = dayStartUtc(date, club.utcOffsetMin) + DAY;
  const [courts, rows] = await Promise.all([clubCourts(db, club.id), bookingsBetween(db, club.id, from, to)]);
  const ids = rows.map((b) => b.id);
  const [shareRows, matchRows] = ids.length
    ? await Promise.all([
        db.select().from(schema.shares).where(inArray(schema.shares.bookingId, ids)),
        db.select().from(schema.matches).where(inArray(schema.matches.bookingId, ids)),
      ])
    : [[], []];
  const sharesBy = new Map<string, (typeof shareRows)[number][]>();
  for (const s of shareRows) sharesBy.set(s.bookingId, [...(sharesBy.get(s.bookingId) ?? []), s]);

  const openMinutes = Math.max(0, club.closeMin - club.openMin) * courts.length;
  const live = rows.filter((b) => b.status === 'held' || b.status === 'confirmed');
  const dayStats = (key: string) => {
    const onDay = live.filter((b) => dateKeyAt(b.startsAt, club.utcOffsetMin) === key);
    const played = onDay.filter((b) => b.source !== 'block');
    const bookedMin = played.reduce((sum, b) => sum + (b.endsAt - b.startsAt) / MIN, 0);
    const paid = onDay.reduce((sum, b) => sum + paidOf(sharesBy.get(b.id) ?? []), 0);
    const owed = onDay
      .filter((b) => b.status === 'confirmed')
      .reduce(
        (sum, b) =>
          sum + (sharesBy.get(b.id) ?? []).filter((s) => s.status === 'pending').reduce((t, s) => t + s.amountIdr, 0),
        0,
      );
    return { onDay, played, paid, owed, occupancy: openMinutes ? Math.min(1, bookedMin / openMinutes) : 0 };
  };

  const today = dayStats(date);
  const users = new Map<string, string | null>();
  const hostIds = today.onDay.map((b) => b.hostUserId).filter((x): x is string => Boolean(x));
  if (hostIds.length) {
    const found = await db
      .select({ id: schema.users.id, phone: schema.users.phone })
      .from(schema.users)
      .where(inArray(schema.users.id, hostIds));
    for (const u of found) users.set(u.id, u.phone);
  }
  const dayRows: AdminBookingRow[] = rows
    .filter((b) => dateKeyAt(b.startsAt, club.utcOffsetMin) === date && b.status !== 'expired')
    .map((b) => {
      const s = sharesBy.get(b.id) ?? [];
      const m = matchRows.find((x) => x.bookingId === b.id);
      const seatsOpen = s.filter((x) => x.userId === null && x.status === 'pending').length;
      return {
        id: b.id,
        courtId: b.courtId,
        startMin: Math.round((b.startsAt - dayStartUtc(date, club.utcOffsetMin)) / MIN),
        durationMin: Math.round((b.endsAt - b.startsAt) / MIN),
        status: b.status,
        source: b.source,
        hostName: b.hostName,
        hostPhone: b.hostPhone ?? (b.hostUserId ? (users.get(b.hostUserId) ?? null) : null),
        totalIdr: b.totalIdr,
        paidIdr: paidOf(s),
        split: b.split,
        match: m
          ? {
              id: m.id,
              levelMin: m.levelMin,
              levelMax: m.levelMax,
              note: m.note,
              seatsOpen,
              status: m.status === 'cancelled' ? 'cancelled' : seatsOpen === 0 ? 'full' : 'open',
            }
          : null,
        note: b.note,
      };
    });

  const [refunds] = await db
    .select({ n: sql<number>`count(*)`, idr: sql<number>`coalesce(sum(${schema.paymentOrders.amountIdr}), 0)` })
    .from(schema.paymentOrders)
    .where(and(eq(schema.paymentOrders.clubId, club.id), eq(schema.paymentOrders.refundStatus, 'due')));

  // A court switched off keeps its bookings. If any fall on this date, the
  // sheet still needs the court to draw them under.
  const clubDto = await adminClub(db, c.env, club);
  const shown = new Set(clubDto.courts.map((x) => x.id));
  const missing = [...new Set(dayRows.map((r) => r.courtId))].filter((id) => !shown.has(id));
  if (missing.length) {
    const off = await db.select().from(schema.courts).where(inArray(schema.courts.id, missing));
    clubDto.courts.push(...off.map(courtDto));
  }

  const overview: ClubOverview = {
    club: clubDto,
    date,
    bookings: dayRows,
    stats: {
      paidIdr: today.paid,
      outstandingIdr: today.owed,
      occupancy: today.occupancy,
      bookings: today.played.length,
      openMatches: dayRows.filter((r) => r.match?.status === 'open' && r.status !== 'cancelled').length,
      refundsDue: Number(refunds?.n ?? 0),
      refundsDueIdr: Number(refunds?.idr ?? 0),
    },
    week: Array.from({ length: 7 }, (_, i) => {
      const key = addDays(weekStart, i);
      const s = dayStats(key);
      return { date: key, paidIdr: s.paid, occupancy: s.occupancy };
    }),
  };
  return c.json(overview);
});

admin.patch('/settings', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const input = await body(c, updateClubSchema);
  const touchesPayments =
    input.midtransServerKey !== undefined ||
    input.midtransClientKey !== undefined ||
    input.midtransProduction !== undefined;
  if (touchesPayments) {
    // Whoever holds the server key decides where players' money goes.
    const staff = await requireStaff(db, club.id, c.var.user!.id);
    if (staff.role !== 'owner') fail(403, 'Only the club owner can change payment keys.', 'owner_only');
  }
  const openMin = input.openMin ?? club.openMin;
  const closeMin = input.closeMin ?? club.closeMin;
  if (closeMin <= openMin) fail(422, 'Closing time must be after opening time.', 'invalid');
  const patch: Partial<typeof schema.clubs.$inferInsert> = {
    ...(input.name !== undefined && { name: input.name }),
    ...(input.city !== undefined && { city: input.city }),
    ...(input.address !== undefined && { address: input.address || null }),
    ...(input.about !== undefined && { about: input.about || null }),
    ...(input.whatsapp !== undefined && { whatsapp: input.whatsapp || null }),
    ...(input.utcOffsetMin !== undefined && { utcOffsetMin: input.utcOffsetMin }),
    ...(input.holdMinutes !== undefined && { holdMinutes: input.holdMinutes }),
    ...(input.cancelHours !== undefined && { cancelHours: input.cancelHours }),
    ...(input.bookingWindowDays !== undefined && { bookingWindowDays: input.bookingWindowDays }),
    ...(input.midtransClientKey !== undefined && { midtransClientKey: input.midtransClientKey || null }),
    ...(input.midtransProduction !== undefined && { midtransProduction: input.midtransProduction }),
    openMin,
    closeMin,
  };
  if (input.midtransServerKey !== undefined) {
    patch.midtransServerKeyEnc = input.midtransServerKey
      ? await seal(input.midtransServerKey, c.env.PAYMENT_KEY_SECRET)
      : null;
  }
  await db.update(schema.clubs).set(patch).where(eq(schema.clubs.id, club.id));
  return c.json(await adminClub(db, c.env, await clubById(db, club.id)));
});

// ─── Courts ────────────────────────────────────────────────────────────────
admin.get('/courts', async (c) => {
  const rows = await clubCourts(c.var.db, c.req.param('clubId')!, false);
  return c.json(rows.map(courtDto));
});

admin.post('/courts', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const input = await body(c, courtSchema);
  const existing = await clubCourts(db, club.id, true);
  const limit = courtLimit(club.plan as PlanId | 'trial');
  if (limit !== null && existing.length >= limit) {
    fail(403, `Your plan includes ${limit} courts. Move to a bigger plan to add more.`, 'plan_limit');
  }
  const row = {
    id: newId(),
    clubId: club.id,
    name: input.name,
    sport: input.sport,
    indoor: input.indoor,
    basePricePerHour: input.basePricePerHour,
    active: true,
    sort: existing.length,
  };
  await db.insert(schema.courts).values(row);
  return c.json(courtDto(row), 201);
});

admin.patch('/courts/:courtId', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const court = await db.query.courts.findFirst({ where: eq(schema.courts.id, c.req.param('courtId')) });
  if (!court || court.clubId !== club.id) fail(404, 'Court not found.', 'not_found');
  const input = await body(c, courtSchema.partial());
  if (input.active === true && !court!.active) {
    const limit = courtLimit(club.plan as PlanId | 'trial');
    const live = await clubCourts(db, club.id, true);
    if (limit !== null && live.length >= limit) fail(403, `Your plan includes ${limit} courts.`, 'plan_limit');
  }
  await db.update(schema.courts).set(input).where(eq(schema.courts.id, court!.id));
  const fresh = await db.query.courts.findFirst({ where: eq(schema.courts.id, court!.id) });
  return c.json(courtDto(fresh!));
});

// ─── Pricing ───────────────────────────────────────────────────────────────
const ruleDto = (r: typeof schema.priceRules.$inferSelect): PriceRuleDto => ({
  id: r.id,
  courtId: r.courtId,
  days: r.days,
  startMin: r.startMin,
  endMin: r.endMin,
  pricePerHour: r.pricePerHour,
  label: r.label,
});

admin.get('/price-rules', async (c) => {
  const rows = await c.var.db
    .select()
    .from(schema.priceRules)
    .where(eq(schema.priceRules.clubId, c.req.param('clubId')!))
    .orderBy(asc(schema.priceRules.sort));
  return c.json(rows.map(ruleDto));
});

admin.put('/price-rules', async (c) => {
  const db = c.var.db;
  const clubId = c.req.param('clubId')!;
  const { rules } = await body(c, priceRulesSchema);
  const courtIds = new Set((await clubCourts(db, clubId, false)).map((x) => x.id));
  if (rules.some((r) => r.courtId !== null && !courtIds.has(r.courtId))) fail(422, 'Unknown court in a rule.', 'invalid');
  const rows = rules.map((r, i) => ({ id: newId(), clubId, ...r, sort: i }));
  const writes: Write[] = [db.delete(schema.priceRules).where(eq(schema.priceRules.clubId, clubId))];
  if (rows.length) writes.push(db.insert(schema.priceRules).values(rows));
  await db.batch(writes as [Write, ...Write[]]);
  return c.json(rows.map(ruleDto));
});

// ─── Walk-ins, blocks and the booking sheet ────────────────────────────────
function adminRow(loaded: Awaited<ReturnType<typeof loadBooking>>): AdminBookingRow {
  const dto = bookingDto(loaded, null, true);
  return {
    id: dto.id,
    courtId: dto.courtId,
    startMin: dto.startMin,
    durationMin: dto.durationMin,
    status: dto.status,
    source: dto.source,
    hostName: dto.hostName,
    hostPhone: loaded.booking.hostPhone,
    totalIdr: dto.totalIdr,
    paidIdr: dto.paidIdr,
    split: loaded.booking.split,
    match: dto.match,
    note: dto.note,
  };
}

admin.post('/bookings', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const input = await body(c, adminBookingSchema);
  if (!isDateKey(input.date)) fail(422, 'Use a date like 2026-12-06.', 'invalid');
  const court = await db.query.courts.findFirst({ where: eq(schema.courts.id, input.courtId) });
  if (!court || court.clubId !== club.id) fail(404, 'Court not found.', 'not_found');
  // Staff may book any time the club is open, including past the public window.
  const { startsAt, endsAt } = checkTime(club, input.date, input.startMin, input.durationMin, 365, Date.now() - DAY);
  await releaseLapsed(db, club.id);
  const id = newId();
  const now = Date.now();
  const amount =
    input.kind === 'block'
      ? 0
      : (input.amountIdr ??
        priceBooking({
          courtId: court!.id,
          basePricePerHour: court!.basePricePerHour,
          rules: await clubRules(db, club.id),
          weekday: weekdayOf(input.date),
          startMin: input.startMin,
          durationMin: input.durationMin,
        }));
  const extra: Write[] = [];
  if (input.kind === 'walkin' && amount > 0) {
    extra.push(
      db.insert(schema.shares).values({
        id: newId(),
        bookingId: id,
        seat: 1,
        name: input.name || 'Walk-in',
        amountIdr: amount,
        status: 'paid',
        paidAt: now,
        method: 'cash',
      }),
    );
  }
  await insertBooking(
    db,
    {
      id,
      clubId: club.id,
      courtId: court!.id,
      hostName: input.kind === 'block' ? (input.name || 'Blocked') : input.name || 'Walk-in',
      hostPhone: input.phone || null,
      startsAt,
      endsAt,
      status: 'confirmed',
      source: input.kind,
      totalIdr: amount,
      split: 1,
      inviteCode: newId(10),
      note: input.note || null,
      createdAt: now,
    },
    extra,
  );
  return c.json(adminRow(await loadBooking(db, id)), 201);
});

async function clubBooking(c: { var: AppContext['Variables'] }, clubId: string, bookingId: string) {
  const loaded = await loadBooking(c.var.db, bookingId);
  if (loaded.club.id !== clubId) fail(404, 'Booking not found.', 'not_found');
  return loaded;
}

admin.get('/bookings/:id', async (c) => {
  const loaded = await clubBooking(c, c.req.param('clubId')!, c.req.param('id'));
  return c.json(bookingDto(loaded, c.var.user!.id, true));
});

admin.post('/bookings/:id/cancel', async (c) => {
  const db = c.var.db;
  const loaded = await clubBooking(c, c.req.param('clubId')!, c.req.param('id'));
  await cancelBooking(db, loaded.booking);
  return c.json(adminRow(await loadBooking(db, loaded.booking.id)));
});

admin.post('/shares/:id/mark-paid', async (c) => {
  const db = c.var.db;
  const share = await db.query.shares.findFirst({ where: eq(schema.shares.id, c.req.param('id')) });
  if (!share) fail(404, 'Seat not found.', 'not_found');
  const loaded = await clubBooking(c, c.req.param('clubId')!, share!.bookingId);
  if (share!.status !== 'pending') fail(409, 'This seat is already settled.', 'settled');
  if (['cancelled', 'expired'].includes(loaded.booking.status)) fail(409, 'This game is no longer on.', 'closed');
  const marked = await db
    .update(schema.shares)
    .set({ status: 'paid', paidAt: Date.now(), method: 'cash', claimedAt: null, name: share!.name ?? `Seat ${share!.seat}` })
    .where(and(eq(schema.shares.id, share!.id), eq(schema.shares.status, 'pending')))
    .returning();
  if (!marked.length) fail(409, 'This seat is already settled.', 'settled');
  // Money taken at the desk means the game is on: confirm a held booking so
  // its hold cannot lapse with a paid seat inside it.
  if (loaded.booking.status === 'held') {
    await db
      .update(schema.bookings)
      .set({ status: 'confirmed', holdExpiresAt: null })
      .where(eq(schema.bookings.id, loaded.booking.id));
  }
  return c.json(bookingDto(await loadBooking(db, loaded.booking.id), c.var.user!.id, true));
});

// ─── Memberships ───────────────────────────────────────────────────────────
admin.get('/membership-plans', async (c) => {
  const rows = await c.var.db
    .select()
    .from(schema.membershipPlans)
    .where(eq(schema.membershipPlans.clubId, c.req.param('clubId')!));
  return c.json(rows.map(planDto));
});

admin.post('/membership-plans', async (c) => {
  const input = await body(c, membershipPlanSchema);
  const row = { id: newId(), clubId: c.req.param('clubId')!, ...input, active: input.active ?? true };
  await c.var.db.insert(schema.membershipPlans).values(row);
  return c.json(planDto(row), 201);
});

admin.patch('/membership-plans/:id', async (c) => {
  const db = c.var.db;
  const plan = await db.query.membershipPlans.findFirst({ where: eq(schema.membershipPlans.id, c.req.param('id')) });
  if (!plan || plan.clubId !== c.req.param('clubId')) fail(404, 'Membership not found.', 'not_found');
  const input = await body(c, membershipPlanSchema.partial());
  await db.update(schema.membershipPlans).set(input).where(eq(schema.membershipPlans.id, plan!.id));
  const fresh = await db.query.membershipPlans.findFirst({ where: eq(schema.membershipPlans.id, plan!.id) });
  return c.json(planDto(fresh!));
});

admin.get('/members', async (c) => {
  const now = Date.now();
  const rows = await c.var.db
    .select({
      id: schema.memberships.id,
      userId: schema.memberships.userId,
      name: schema.users.name,
      email: schema.users.email,
      planName: schema.membershipPlans.name,
      status: schema.memberships.status,
      endsAt: schema.memberships.endsAt,
    })
    .from(schema.memberships)
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .innerJoin(schema.membershipPlans, eq(schema.membershipPlans.id, schema.memberships.planId))
    .where(eq(schema.memberships.clubId, c.req.param('clubId')!))
    .orderBy(desc(schema.memberships.createdAt))
    .limit(500);
  const members: MemberRow[] = rows.map((r) => ({ ...r, status: r.status === 'active' && (r.endsAt ?? 0) < now ? 'expired' : r.status }));
  return c.json(members);
});

// ─── Lob subscription ──────────────────────────────────────────────────────
const billingDto = (o: typeof schema.billingOrders.$inferSelect): BillingOrderDto => ({
  id: o.id,
  plan: o.plan,
  months: o.months,
  amountIdr: o.amountIdr,
  status: o.status,
  createdAt: o.createdAt,
  paidAt: o.paidAt,
});

admin.get('/billing', async (c) => {
  const db = c.var.db;
  const club = await clubById(db, c.req.param('clubId')!);
  const orders = await db
    .select()
    .from(schema.billingOrders)
    .where(eq(schema.billingOrders.clubId, club.id))
    .orderBy(desc(schema.billingOrders.createdAt))
    .limit(50);
  return c.json({ plan: planState(club), orders: orders.map(billingDto) });
});

admin.post('/billing/checkout', async (c) => {
  const db = c.var.db;
  const user = requireUser(c);
  await limitAction(c.env, user.id);
  const club = await clubById(db, c.req.param('clubId')!);
  const input = await body(c, billingCheckoutSchema);
  const plan = input.plan as PlanId;
  const live = await clubCourts(db, club.id, true);
  const limit = PLANS[plan].maxCourts;
  if (limit !== null && live.length > limit) {
    fail(409, `You have ${live.length} active courts and ${PLANS[plan].name} includes ${limit}. Turn some off or pick a bigger plan.`, 'plan_limit');
  }
  const id = newId();
  const amountIdr = planPrice(plan, input.months);
  await db.insert(schema.billingOrders).values({
    id,
    clubId: club.id,
    plan,
    months: input.months,
    amountIdr,
    status: 'pending',
    createdAt: Date.now(),
  });
  const payment = await startPayment(db, c.env, {
    account: platformAccount(c.env),
    kind: 'billing',
    refId: id,
    clubId: club.id,
    user,
    amountIdr,
    description: `Lob ${PLANS[plan].name}, ${input.months} month${input.months > 1 ? 's' : ''}`,
    returnTo: `/admin/${club.id}/billing`,
    expiryMinutes: 60 * 24,
  });
  return c.json(payment, 201);
});

// ─── Refunds ───────────────────────────────────────────────────────────────
const refundColumns = {
  order: schema.paymentOrders,
  userName: schema.users.name,
  userEmail: schema.users.email,
  shareName: schema.shares.name,
  bookingId: schema.shares.bookingId,
};

type RefundSource = {
  order: typeof schema.paymentOrders.$inferSelect;
  userName: string | null;
  userEmail: string | null;
  shareName: string | null;
  bookingId: string | null;
};

const refundRow = ({ order, userName, userEmail, shareName, bookingId }: RefundSource): RefundRow => ({
  orderId: order.id,
  kind: order.kind === 'membership' ? 'membership' : 'share',
  amountIdr: order.amountIdr,
  description: order.description,
  reason: order.refundReason ?? 'seat_lost',
  playerName: userName ?? shareName,
  playerEmail: userEmail,
  bookingId,
  paidAt: order.paidAt,
  status: order.refundStatus === 'refunded' ? 'refunded' : 'due',
  refundedAt: order.refundedAt,
});

function refundQuery(db: Db) {
  return db
    .select(refundColumns)
    .from(schema.paymentOrders)
    .leftJoin(schema.users, eq(schema.users.id, schema.paymentOrders.userId))
    .leftJoin(
      schema.shares,
      and(eq(schema.paymentOrders.kind, 'share'), eq(schema.shares.id, schema.paymentOrders.refId)),
    );
}

admin.get('/refunds', async (c) => {
  const rows = await refundQuery(c.var.db)
    .where(and(eq(schema.paymentOrders.clubId, c.req.param('clubId')!), isNotNull(schema.paymentOrders.refundStatus)))
    .orderBy(
      sql`case when ${schema.paymentOrders.refundStatus} = 'due' then 0 else 1 end`,
      desc(schema.paymentOrders.paidAt),
    )
    .limit(200);
  return c.json(rows.map(refundRow));
});

admin.post('/refunds/:orderId/mark-refunded', async (c) => {
  const db = c.var.db;
  const clubId = c.req.param('clubId')!;
  const orderId = c.req.param('orderId');
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, orderId) });
  if (!order || order.clubId !== clubId || order.kind === 'billing') fail(404, 'Refund not found.', 'not_found');
  if (!order!.refundStatus) fail(409, 'This payment is not owed back.', 'not_due');
  if (order!.refundStatus === 'due') {
    const writes: Write[] = [
      db
        .update(schema.paymentOrders)
        .set({ refundStatus: 'refunded', refundedAt: Date.now() })
        .where(and(eq(schema.paymentOrders.id, order!.id), eq(schema.paymentOrders.refundStatus, 'due'))),
    ];
    // Only a refund for a cancelled game was the seat's own payment. A late
    // or duplicate payment leaves the seat as it is (it may be someone else's).
    if (order!.kind === 'share' && order!.refundReason === 'cancelled') {
      writes.push(
        db
          .update(schema.shares)
          .set({ status: 'refunded' })
          .where(and(eq(schema.shares.id, order!.refId), eq(schema.shares.status, 'refund_due'))),
      );
    }
    await db.batch(writes as [Write, ...Write[]]);
  }
  const [row] = await refundQuery(db).where(eq(schema.paymentOrders.id, order!.id)).limit(1);
  return c.json(refundRow(row!));
});

export { admin };
