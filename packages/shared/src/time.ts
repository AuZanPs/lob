/**
 * Club-local time without a time-zone database. Indonesian zones are fixed
 * offsets (WIB +7, WITA +8, WIT +9) with no daylight saving, so a club stores
 * its offset in minutes and every wall-clock value is derived from it.
 */

const MIN = 60_000;
const DAY = 24 * 60 * MIN;

/** A calendar date as `YYYY-MM-DD`. */
export type DateKey = string;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateKey(value: string): value is DateKey {
  if (!DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** The club-local date of an instant. */
export function dateKeyAt(ms: number, offsetMin: number): DateKey {
  return new Date(ms + offsetMin * MIN).toISOString().slice(0, 10);
}

/** The instant of local midnight that starts `date`. */
export function dayStartUtc(date: DateKey, offsetMin: number): number {
  return Date.parse(`${date}T00:00:00Z`) - offsetMin * MIN;
}

/** Instant for `minutes` after local midnight on `date`. */
export function atLocal(date: DateKey, minutes: number, offsetMin: number): number {
  return dayStartUtc(date, offsetMin) + minutes * MIN;
}

/** Minutes after local midnight for an instant. */
export function localMinutes(ms: number, offsetMin: number): number {
  return Math.floor((((ms + offsetMin * MIN) % DAY) + DAY) % DAY / MIN);
}

/** 0 = Sunday … 6 = Saturday, in club-local time. */
export function weekdayOf(date: DateKey): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function addDays(date: DateKey, days: number): DateKey {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

/** `HH:MM` for minutes after midnight; 1440 reads as `24:00`. */
export function minutesLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseMinutesLabel(label: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(label);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59 || (h === 24 && mm !== 0)) return null;
  return h * 60 + mm;
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `Sat 6 Dec` */
export function dateLabel(date: DateKey): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${DAY_SHORT[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]}`;
}

export const WEEKDAY_SHORT = DAY_SHORT;
