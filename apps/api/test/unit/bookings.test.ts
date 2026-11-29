import { describe, expect, it } from 'vitest';
import { dayStartUtc } from '@lob/shared';
import { checkTime, gridRange, slotStarts } from '../../src/lib/bookings';
import type { ClubRow } from '../../src/lib/club';
import { ApiFailure } from '../../src/lib/http';

const MIN = 60_000;
const HOUR = 60 * MIN;

// Open 06:00 to 23:00, WIB.
const club = { openMin: 360, closeMin: 1380, utcOffsetMin: 420 } as ClubRow;
// 2026-12-01 08:00 WIB.
const NOW = dayStartUtc('2026-12-01', 420) + 8 * HOUR;

function codeOf(fn: () => unknown): string | undefined {
  try {
    fn();
  } catch (err) {
    if (err instanceof ApiFailure) return err.code;
    throw err;
  }
  return undefined;
}

describe('slotStarts', () => {
  it('lists each half hour a booking covers', () => {
    const start = Date.UTC(2026, 11, 1, 12);
    expect(slotStarts(start, start + 90 * MIN)).toEqual([start, start + 30 * MIN, start + 60 * MIN]);
  });

  it('is empty for an empty or backwards range', () => {
    expect(slotStarts(1000, 1000)).toEqual([]);
    expect(slotStarts(2000, 1000)).toEqual([]);
  });
});

describe('checkTime', () => {
  it('returns the instants for a valid time', () => {
    const { startsAt, endsAt } = checkTime(club, '2026-12-02', 19 * 60, 90, 14, NOW);
    expect(startsAt).toBe(dayStartUtc('2026-12-02', 420) + 19 * HOUR);
    expect(endsAt - startsAt).toBe(90 * MIN);
  });

  it('takes a game that ends exactly at closing time', () => {
    expect(codeOf(() => checkTime(club, '2026-12-02', 1380 - 60, 60, 14, NOW))).toBeUndefined();
  });

  it('refuses a game that runs past closing time', () => {
    expect(codeOf(() => checkTime(club, '2026-12-02', 1380 - 30, 60, 14, NOW))).toBe('closed');
  });

  it('refuses a start before opening', () => {
    expect(codeOf(() => checkTime(club, '2026-12-02', 330, 60, 14, NOW))).toBe('closed');
  });

  it('refuses starts off the half-hour grid', () => {
    expect(codeOf(() => checkTime(club, '2026-12-02', 19 * 60 + 15, 60, 14, NOW))).toBe('invalid_time');
    expect(codeOf(() => checkTime(club, '2026-12-02', 19 * 60 + 0.5, 60, 14, NOW))).toBe('invalid_time');
  });

  it('refuses odd or empty durations', () => {
    expect(codeOf(() => checkTime(club, '2026-12-02', 19 * 60, 45, 14, NOW))).toBe('invalid_time');
    expect(codeOf(() => checkTime(club, '2026-12-02', 19 * 60, 0, 14, NOW))).toBe('invalid_time');
    expect(codeOf(() => checkTime(club, '2026-12-02', 19 * 60, -60, 14, NOW))).toBe('invalid_time');
  });

  it('refuses a time that has passed today', () => {
    expect(codeOf(() => checkTime(club, '2026-12-01', 7 * 60, 60, 14, NOW))).toBe('past');
    expect(codeOf(() => checkTime(club, '2026-12-01', 8 * 60, 60, 14, NOW))).toBeUndefined();
  });

  it('opens exactly `windowDays` ahead in club time', () => {
    expect(codeOf(() => checkTime(club, '2026-12-15', 22 * 60, 60, 14, NOW))).toBeUndefined();
    expect(codeOf(() => checkTime(club, '2026-12-16', 6 * 60, 60, 14, NOW))).toBe('too_far');
  });

  it('uses the club-local date near midnight UTC', () => {
    // 23:30 UTC on 1 Dec is already 06:30 on 2 Dec in WIB.
    const lateUtc = Date.UTC(2026, 11, 1, 23, 30);
    expect(codeOf(() => checkTime(club, '2026-12-02', 6 * 60, 60, 0, lateUtc))).toBe('past');
    expect(codeOf(() => checkTime(club, '2026-12-02', 7 * 60, 60, 0, lateUtc))).toBeUndefined();
    expect(codeOf(() => checkTime(club, '2026-12-03', 7 * 60, 60, 0, lateUtc))).toBe('too_far');
  });
});

describe('gridRange', () => {
  it('is the opening hours when nothing is booked outside them', () => {
    expect(gridRange(360, 1380, [600, 630])).toEqual({ from: 360, to: 1380 });
  });

  it('widens to show games booked before the hours changed', () => {
    expect(gridRange(480, 1320, [360, 390, 1320, 1350])).toEqual({ from: 360, to: 1380 });
  });

  it('keeps to the day and the 30-minute grid', () => {
    expect(gridRange(0, 1440, [-30, 1440, 2000])).toEqual({ from: 0, to: 1440 });
    expect(gridRange(480, 1320, [395])).toEqual({ from: 390, to: 1320 });
  });

  it('does not invert when hours are stored the wrong way round', () => {
    expect(gridRange(1320, 480, [])).toEqual({ from: 480, to: 1320 });
  });
});
