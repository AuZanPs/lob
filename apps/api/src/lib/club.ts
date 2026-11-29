import { and, asc, eq, gt } from 'drizzle-orm';
import {
  DEFAULT_HOLD_MIN,
  courtLimit,
  type ClubPlanState,
  type CourtDto,
  type MembershipPlanDto,
  type PlanId,
  type PriceRule,
  type PublicClub,
} from '@lob/shared';
import type { Db } from '../db';
import { schema } from '../db';
import { fail } from './http';

export type ClubRow = typeof schema.clubs.$inferSelect;
export type CourtRow = typeof schema.courts.$inferSelect;

export function planState(club: ClubRow, now = Date.now()): ClubPlanState {
  return {
    plan: club.plan as PlanId | 'trial',
    activeUntil: club.planUntil,
    active: club.planUntil > now,
    courtLimit: courtLimit(club.plan as PlanId | 'trial'),
  };
}

export const courtDto = (c: CourtRow): CourtDto => ({
  id: c.id,
  name: c.name,
  sport: c.sport,
  indoor: c.indoor,
  basePricePerHour: c.basePricePerHour,
  active: c.active,
  sort: c.sort,
});

export const planDto = (p: typeof schema.membershipPlans.$inferSelect): MembershipPlanDto => ({
  id: p.id,
  name: p.name,
  priceIdr: p.priceIdr,
  discountPct: p.discountPct,
  bookingWindowDays: p.bookingWindowDays,
  active: p.active,
});

export async function clubBySlug(db: Db, slug: string): Promise<ClubRow> {
  const club = await db.query.clubs.findFirst({ where: eq(schema.clubs.slug, slug) });
  return club ?? fail(404, 'No club at this address.', 'not_found');
}

export async function clubById(db: Db, id: string): Promise<ClubRow> {
  const club = await db.query.clubs.findFirst({ where: eq(schema.clubs.id, id) });
  return club ?? fail(404, 'Club not found.', 'not_found');
}

export async function clubCourts(db: Db, clubId: string, activeOnly = true) {
  return db
    .select()
    .from(schema.courts)
    .where(
      activeOnly
        ? and(eq(schema.courts.clubId, clubId), eq(schema.courts.active, true))
        : eq(schema.courts.clubId, clubId),
    )
    .orderBy(asc(schema.courts.sort), asc(schema.courts.name));
}

export async function clubRules(db: Db, clubId: string): Promise<PriceRule[]> {
  const rows = await db
    .select()
    .from(schema.priceRules)
    .where(eq(schema.priceRules.clubId, clubId))
    .orderBy(asc(schema.priceRules.sort));
  return rows.map((r) => ({
    courtId: r.courtId,
    days: r.days,
    startMin: r.startMin,
    endMin: r.endMin,
    pricePerHour: r.pricePerHour,
    label: r.label,
  }));
}

/** The user's active membership at a club, if any. */
export async function activeMembership(db: Db, clubId: string, userId: string | null, now = Date.now()) {
  if (!userId) return null;
  const rows = await db
    .select({
      planId: schema.memberships.planId,
      endsAt: schema.memberships.endsAt,
      name: schema.membershipPlans.name,
      discountPct: schema.membershipPlans.discountPct,
      bookingWindowDays: schema.membershipPlans.bookingWindowDays,
    })
    .from(schema.memberships)
    .innerJoin(schema.membershipPlans, eq(schema.membershipPlans.id, schema.memberships.planId))
    .where(
      and(
        eq(schema.memberships.clubId, clubId),
        eq(schema.memberships.userId, userId),
        eq(schema.memberships.status, 'active'),
        gt(schema.memberships.endsAt, now),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function publicClub(db: Db, club: ClubRow, userId: string | null): Promise<PublicClub> {
  const [courts, plans, mine] = await Promise.all([
    clubCourts(db, club.id),
    db
      .select()
      .from(schema.membershipPlans)
      .where(and(eq(schema.membershipPlans.clubId, club.id), eq(schema.membershipPlans.active, true))),
    activeMembership(db, club.id, userId),
  ]);
  return {
    id: club.id,
    slug: club.slug,
    name: club.name,
    city: club.city,
    address: club.address,
    about: club.about,
    whatsapp: club.whatsapp,
    utcOffsetMin: club.utcOffsetMin,
    openMin: club.openMin,
    closeMin: club.closeMin,
    bookingWindowDays: Math.max(club.bookingWindowDays, mine?.bookingWindowDays ?? 0),
    cancelHours: club.cancelHours,
    holdMinutes: club.holdMinutes || DEFAULT_HOLD_MIN,
    acceptingBookings: planState(club).active,
    courts: courts.map(courtDto),
    membershipPlans: plans.map(planDto),
    myMembership: mine
      ? { planId: mine.planId, name: mine.name, discountPct: mine.discountPct, endsAt: mine.endsAt ?? 0 }
      : null,
  };
}

/** Throws unless the user runs the club. */
export async function requireStaff(db: Db, clubId: string, userId: string) {
  const row = await db.query.clubStaff.findFirst({
    where: and(eq(schema.clubStaff.clubId, clubId), eq(schema.clubStaff.userId, userId)),
  });
  return row ?? fail(403, 'You do not run this club.', 'forbidden');
}
