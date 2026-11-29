import { LEVEL_MAX, LEVEL_MIN } from './constants';

const idr = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
});

/** `Rp 350.000`, the way Indonesian receipts print it. */
export function formatIdr(amount: number): string {
  return idr.format(amount).replace(/ /g, ' ');
}

/** `Rp 350rb`, for dense grids. */
export function formatIdrShort(amount: number): string {
  if (amount >= 1_000_000) {
    const jt = amount / 1_000_000;
    return `Rp ${Number.isInteger(jt) ? jt : jt.toFixed(1)}jt`;
  }
  if (amount >= 1000) return `Rp ${Math.round(amount / 1000)}rb`;
  return `Rp ${amount}`;
}

/** 35 → `3.5` */
export function levelLabel(level: number): string {
  return (level / 10).toFixed(1);
}

export function clampLevel(level: number): number {
  return Math.min(LEVEL_MAX, Math.max(LEVEL_MIN, Math.round(level)));
}

export function levelRangeLabel(min: number, max: number): string {
  if (min <= LEVEL_MIN && max >= LEVEL_MAX) return 'All levels';
  return `${levelLabel(min)} to ${levelLabel(max)}`;
}

/** URL-safe slug for a club name. */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/**
 * A `wa.me` link that opens WhatsApp with `text` filled in. With no number it
 * opens the share sheet so the player picks the group chat.
 */
export function whatsappLink(text: string, phone?: string | null): string {
  const to = phone ? normalizePhone(phone) : '';
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** `0812-3456-7890` → `6281234567890` */
export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
}
