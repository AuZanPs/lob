/** Sports a court can host. Pickleball courts are often taped onto padel or tennis floors. */
export const SPORTS = ['padel', 'pickleball'] as const;
export type Sport = (typeof SPORTS)[number];

export const SPORT_LABEL: Record<Sport, string> = {
  padel: 'Padel',
  pickleball: 'Pickleball',
};

/** Seats in a standard doubles game. Both sports are played four to a court. */
export const SEATS_PER_SPORT: Record<Sport, number> = {
  padel: 4,
  pickleball: 4,
};

/** Bookings start on this grid, in minutes. */
export const SLOT_STEP_MIN = 30;

/** Lengths a player can pick when booking. */
export const DURATIONS_MIN = [60, 90, 120] as const;

/**
 * Player level, stored as tenths so it stays an integer (35 = 3.5).
 * The 1.0 to 7.0 scale is the one padel players already use.
 */
export const LEVEL_MIN = 10;
export const LEVEL_MAX = 70;

export const DEFAULT_UTC_OFFSET_MIN = 7 * 60; // WIB

/** Indonesian time zones by fixed offset. None of them observe daylight saving. */
export const TIME_ZONES = [
  { offset: 7 * 60, label: 'WIB (UTC+7)' },
  { offset: 8 * 60, label: 'WITA (UTC+8)' },
  { offset: 9 * 60, label: 'WIT (UTC+9)' },
] as const;

/** How long an unpaid booking or claimed seat holds its place. */
export const DEFAULT_HOLD_MIN = 15;

export const TRIAL_DAYS = 14;

/** Lob's own subscription plans for clubs, priced in rupiah per month. */
export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    priceIdr: 299_000,
    maxCourts: 3,
    blurb: 'For a new club finding its regulars.',
    features: [
      'Up to 3 courts',
      'Your own booking page',
      'Split pay with QRIS and e-wallets',
      'Open matches by level',
      'WhatsApp share links',
    ],
  },
  club: {
    id: 'club',
    name: 'Club',
    priceIdr: 599_000,
    maxCourts: 8,
    blurb: 'For a busy club that wants its off-peak hours full.',
    features: [
      'Up to 8 courts',
      'Everything in Starter',
      'Peak and off-peak pricing',
      'Memberships with member rates',
      'Walk-ins and court blocks',
    ],
  },
  venue: {
    id: 'venue',
    name: 'Venue',
    priceIdr: 1_199_000,
    maxCourts: null,
    blurb: 'For multi-court venues running padel and pickleball side by side.',
    features: [
      'Unlimited courts',
      'Everything in Club',
      'Several staff accounts',
      'Priority WhatsApp support',
      'Data export',
    ],
  },
} as const;

export type PlanId = keyof typeof PLANS;
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];

/** Billing periods a club can pay for at once, with the months given free. */
export const BILLING_PERIODS = [
  { months: 1, freeMonths: 0 },
  { months: 12, freeMonths: 2 },
] as const;

export function planPrice(plan: PlanId, months: number): number {
  const period = BILLING_PERIODS.find((p) => p.months === months);
  const free = period?.freeMonths ?? 0;
  return PLANS[plan].priceIdr * (months - free);
}

export function courtLimit(plan: PlanId | 'trial'): number | null {
  if (plan === 'trial') return PLANS.club.maxCourts;
  return PLANS[plan].maxCourts;
}
