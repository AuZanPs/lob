/**
 * Request bodies, validated on the server with these exact schemas and reused
 * by the web forms so both sides agree on limits.
 */
import { z } from 'zod';
import { DURATIONS_MIN, LEVEL_MAX, LEVEL_MIN, PLAN_IDS, SPORTS } from './constants';

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');
const minuteOfDay = z.number().int().min(0).max(24 * 60);
const level = z.number().int().min(LEVEL_MIN).max(LEVEL_MAX);
const idr = z.number().int().min(0).max(100_000_000);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9][0-9\s-]{7,18}$/, 'Enter a phone number')
  .optional()
  .or(z.literal(''));

export const createClubSchema = z.object({
  name: z.string().trim().min(2).max(60),
  city: z.string().trim().min(2).max(60),
  sports: z.array(z.enum(SPORTS)).min(1),
  courtCount: z.number().int().min(1).max(12),
  basePricePerHour: idr.min(10_000),
  whatsapp: phone,
});
export type CreateClubInput = z.infer<typeof createClubSchema>;

export const updateClubSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  address: z.string().trim().max(200).optional(),
  about: z.string().trim().max(600).optional(),
  whatsapp: phone,
  utcOffsetMin: z.union([z.literal(420), z.literal(480), z.literal(540)]).optional(),
  openMin: minuteOfDay.optional(),
  closeMin: minuteOfDay.optional(),
  holdMinutes: z.number().int().min(5).max(60).optional(),
  cancelHours: z.number().int().min(0).max(72).optional(),
  bookingWindowDays: z.number().int().min(1).max(60).optional(),
  /** Midtrans keys for the club's own account. Empty string clears the key. */
  midtransServerKey: z.string().trim().max(120).optional(),
  midtransClientKey: z.string().trim().max(120).optional(),
  midtransProduction: z.boolean().optional(),
});
export type UpdateClubInput = z.infer<typeof updateClubSchema>;

export const courtSchema = z.object({
  name: z.string().trim().min(1).max(40),
  sport: z.enum(SPORTS),
  indoor: z.boolean(),
  basePricePerHour: idr.min(10_000),
  active: z.boolean().optional(),
});
export type CourtInput = z.infer<typeof courtSchema>;

export const priceRuleSchema = z
  .object({
    courtId: z.string().nullable(),
    days: z.number().int().min(1).max(127),
    startMin: minuteOfDay,
    endMin: minuteOfDay,
    pricePerHour: idr.min(10_000),
    label: z.string().trim().min(1).max(30),
  })
  .refine((r) => r.endMin > r.startMin, { message: 'End must be after start', path: ['endMin'] });
export type PriceRuleInput = z.infer<typeof priceRuleSchema>;

export const priceRulesSchema = z.object({ rules: z.array(priceRuleSchema).max(40) });

export const createBookingSchema = z.object({
  courtId: z.string().min(1),
  date: dateKey,
  startMin: minuteOfDay,
  durationMin: z.union(DURATIONS_MIN.map((d) => z.literal(d)) as [z.ZodLiteral<60>, z.ZodLiteral<90>, z.ZodLiteral<120>]),
  /** How many players split the bill. 1 = the host pays it all. */
  split: z.number().int().min(1).max(4),
  /** Opens the empty seats to other players at the club. */
  openMatch: z
    .object({
      levelMin: level,
      levelMax: level,
      note: z.string().trim().max(120).optional(),
    })
    .refine((m) => m.levelMax >= m.levelMin, { message: 'Max level must be at least min' })
    .optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const adminBookingSchema = z.object({
  courtId: z.string().min(1),
  date: dateKey,
  startMin: minuteOfDay,
  durationMin: z.number().int().min(30).max(8 * 60).multipleOf(30),
  kind: z.enum(['walkin', 'block']),
  name: z.string().trim().max(60).optional(),
  phone,
  /** Walk-ins only: the amount taken at the desk. Defaults to the computed price. */
  amountIdr: idr.optional(),
  note: z.string().trim().max(120).optional(),
});
export type AdminBookingInput = z.infer<typeof adminBookingSchema>;

export const profileSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  phone,
  level: level.optional(),
  sport: z.enum(SPORTS).optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;

export const membershipPlanSchema = z.object({
  name: z.string().trim().min(2).max(40),
  priceIdr: idr.min(10_000),
  /** Capped below 100: a booking always has something to pay, which is what starts its hold. */
  discountPct: z.number().int().min(0).max(90),
  bookingWindowDays: z.number().int().min(1).max(60),
  active: z.boolean().optional(),
});
export type MembershipPlanInput = z.infer<typeof membershipPlanSchema>;

export const billingCheckoutSchema = z.object({
  plan: z.enum(PLAN_IDS as [string, ...string[]]),
  months: z.union([z.literal(1), z.literal(12)]),
});
export type BillingCheckoutInput = z.infer<typeof billingCheckoutSchema>;
