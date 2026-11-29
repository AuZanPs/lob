import { describe, expect, it } from 'vitest';
import {
  WEEKDAYS,
  applyDiscount,
  atLocal,
  dateKeyAt,
  dayStartUtc,
  localMinutes,
  planPrice,
  priceBooking,
  splitShares,
  weekdayOf,
  type PriceRule,
} from '../src';

const rules: PriceRule[] = [
  { courtId: null, days: WEEKDAYS, startMin: 17 * 60, endMin: 22 * 60, pricePerHour: 350_000, label: 'Peak' },
  { courtId: 'c2', days: 0b1111111, startMin: 0, endMin: 24 * 60, pricePerHour: 150_000, label: 'Pickleball' },
];

describe('priceBooking', () => {
  it('charges the base rate outside every rule', () => {
    expect(
      priceBooking({ courtId: 'c1', basePricePerHour: 250_000, rules, weekday: 1, startMin: 600, durationMin: 60 }),
    ).toBe(250_000);
  });

  it('charges peak only for the half hours that are peak', () => {
    // 16:30 to 18:00 on a Monday: one off-peak half hour, two peak half hours.
    expect(
      priceBooking({ courtId: 'c1', basePricePerHour: 250_000, rules, weekday: 1, startMin: 990, durationMin: 90 }),
    ).toBe(125_000 + 175_000 + 175_000);
  });

  it('lets a later, court-specific rule win', () => {
    expect(
      priceBooking({ courtId: 'c2', basePricePerHour: 250_000, rules, weekday: 1, startMin: 1080, durationMin: 60 }),
    ).toBe(150_000);
  });

  it('ignores weekday rules at the weekend', () => {
    expect(
      priceBooking({ courtId: 'c1', basePricePerHour: 250_000, rules, weekday: 6, startMin: 1080, durationMin: 60 }),
    ).toBe(250_000);
  });
});

describe('splitShares', () => {
  it('always adds up to the total', () => {
    for (const total of [525_000, 150_000, 333_333, 1_000]) {
      for (const n of [1, 2, 3, 4]) {
        const shares = splitShares(total, n);
        expect(shares).toHaveLength(n);
        expect(shares.reduce((a, b) => a + b, 0)).toBe(total);
      }
    }
  });

  it('rounds guest shares to Rp 1,000 and gives the host the rest', () => {
    expect(splitShares(525_000, 4)).toEqual([132_000, 131_000, 131_000, 131_000]);
  });
});

describe('applyDiscount', () => {
  it('rounds the discount down to Rp 1,000', () => {
    expect(applyDiscount(250_000, 15)).toBe(213_000);
    expect(applyDiscount(250_000, 0)).toBe(250_000);
  });
});

describe('club-local time', () => {
  const WIB = 420;
  it('round-trips local wall-clock times', () => {
    const at = atLocal('2026-12-06', 19 * 60, WIB);
    expect(new Date(at).toISOString()).toBe('2026-12-06T12:00:00.000Z');
    expect(localMinutes(at, WIB)).toBe(19 * 60);
    expect(dateKeyAt(at, WIB)).toBe('2026-12-06');
  });

  it('puts 01:00 WIB on the local date, not the UTC one', () => {
    const at = dayStartUtc('2026-12-06', WIB) + 60 * 60_000;
    expect(dateKeyAt(at, WIB)).toBe('2026-12-06');
    expect(new Date(at).toISOString().slice(0, 10)).toBe('2026-12-05');
  });

  it('knows the weekday of a date', () => {
    expect(weekdayOf('2026-12-06')).toBe(0);
  });
});

describe('planPrice', () => {
  it('gives two months free on a year', () => {
    expect(planPrice('starter', 1)).toBe(299_000);
    expect(planPrice('starter', 12)).toBe(2_990_000);
  });
});
