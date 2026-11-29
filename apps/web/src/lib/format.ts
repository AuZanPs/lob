import {
  LEVEL_MAX,
  LEVEL_MIN,
  SLOT_STEP_MIN,
  dateKeyAt,
  dateLabel,
  levelLabel,
  localMinutes,
  minutesLabel,
  type Sport,
} from '@lob/shared';

/** `19:00–20:30` */
export function timeRange(startMin: number, durationMin: number): string {
  return `${minutesLabel(startMin)}–${minutesLabel(startMin + durationMin)}`;
}

/** `Sat 6 Dec` for an instant, in the club's offset. */
export function stampDate(ms: number, offsetMin: number): string {
  return dateLabel(dateKeyAt(ms, offsetMin));
}

/** `Sat 6 Dec 2026, 19:00` for an instant, in the club's offset. */
export function stampDateTime(ms: number, offsetMin: number): string {
  const key = dateKeyAt(ms, offsetMin);
  return `${dateLabel(key)} ${key.slice(0, 4)}, ${minutesLabel(localMinutes(ms, offsetMin))}`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

/** `14:05` minutes and seconds left, never negative. */
export function countdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Start minutes of every half hour from `from` up to `to`. */
export function halfHours(from: number, to: number): number[] {
  const out: number[] = [];
  for (let m = from; m < to; m += SLOT_STEP_MIN) out.push(m);
  return out;
}

/** 00:00 … 24:00 in half hours, for time selects. */
export const TIME_OPTIONS = Array.from({ length: 49 }, (_, i) => i * SLOT_STEP_MIN);

/** 1.0 … 7.0 in half steps, stored as tenths. */
export const LEVEL_OPTIONS = Array.from(
  { length: (LEVEL_MAX - LEVEL_MIN) / 5 + 1 },
  (_, i) => LEVEL_MIN + i * 5,
);

export function levelText(level: number | null | undefined): string {
  return level == null ? 'No level' : `Level ${levelLabel(level)}`;
}

export function sportsOf(courts: { sport: Sport; active: boolean }[]): Sport[] {
  const set = new Set<Sport>();
  for (const c of courts) if (c.active) set.add(c.sport);
  return (['padel', 'pickleball'] as Sport[]).filter((s) => set.has(s));
}

/** Digits only, as a number; empty reads as null. */
export function parseDigits(value: string): number | null {
  const digits = value.replace(/\D/g, '');
  return digits ? Number(digits) : null;
}

const grouping = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
export function groupDigits(value: number | null): string {
  return value == null ? '' : grouping.format(value);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
