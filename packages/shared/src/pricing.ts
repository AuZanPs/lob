import { SLOT_STEP_MIN } from './constants';

/**
 * A price rule overrides a court's base hourly price for some weekdays and a
 * window of the day. `days` is a bitmask, bit 0 = Sunday. When rules overlap
 * the one listed last wins, so a club can put a narrow promo after a broad
 * peak rule.
 */
export type PriceRule = {
  courtId: string | null;
  days: number;
  startMin: number;
  endMin: number;
  pricePerHour: number;
  label: string;
};

export const ALL_DAYS = 0b1111111;
export const WEEKDAYS = 0b0111110;
export const WEEKEND = 0b1000001;

export function dayInMask(mask: number, weekday: number): boolean {
  return (mask & (1 << weekday)) !== 0;
}

export function maskDays(mask: number): number[] {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => dayInMask(mask, d));
}

/** The rule (if any) that sets the price of one half-hour chunk. */
export function ruleFor(
  rules: PriceRule[],
  courtId: string,
  weekday: number,
  minute: number,
): PriceRule | null {
  let hit: PriceRule | null = null;
  for (const rule of rules) {
    if (rule.courtId !== null && rule.courtId !== courtId) continue;
    if (!dayInMask(rule.days, weekday)) continue;
    if (minute < rule.startMin || minute >= rule.endMin) continue;
    hit = rule;
  }
  return hit;
}

/**
 * Price of a booking in whole rupiah: each half hour is charged at whichever
 * hourly rate applies to it, so a 90-minute game that runs into peak pays the
 * peak rate only for the part that is peak.
 */
export function priceBooking(input: {
  courtId: string;
  basePricePerHour: number;
  rules: PriceRule[];
  weekday: number;
  startMin: number;
  durationMin: number;
}): number {
  const { courtId, basePricePerHour, rules, weekday, startMin, durationMin } = input;
  let total = 0;
  for (let m = startMin; m < startMin + durationMin; m += SLOT_STEP_MIN) {
    const rule = ruleFor(rules, courtId, weekday, m);
    const hourly = rule?.pricePerHour ?? basePricePerHour;
    total += (hourly * SLOT_STEP_MIN) / 60;
  }
  return Math.round(total);
}

/** Member discount, rounded down to the nearest Rp 1,000 off. */
export function applyDiscount(amount: number, pct: number): number {
  if (pct <= 0) return amount;
  const off = Math.floor((amount * Math.min(pct, 100)) / 100 / 1000) * 1000;
  return amount - off;
}

/**
 * Splits a total into `n` shares for the players. Shares are rounded to the
 * nearest Rp 1,000 and the host's share (index 0) absorbs the difference, so
 * the shares always add up to the total.
 */
export function splitShares(total: number, n: number): number[] {
  const count = Math.max(1, Math.floor(n));
  if (count === 1) return [total];
  const each = Math.round(total / count / 1000) * 1000;
  const shares = Array.from({ length: count }, () => each);
  shares[0] = total - each * (count - 1);
  return shares;
}
