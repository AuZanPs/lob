/**
 * Payments through Midtrans Snap. Players pay the club straight into the
 * club's own Midtrans account (its server key, sealed in D1); clubs pay Lob's
 * subscription through Lob's account. Lob never holds players' money and
 * takes no commission.
 *
 * Test mode replaces the Snap page with `/pay/test/:orderId` in the web app.
 * Approving there runs `settleOrder`, the same code a real notification runs.
 */
import { and, eq, gt, sql } from 'drizzle-orm';
import type { PaymentStart } from '@lob/shared';
import type { Db } from '../db';
import { isUniqueViolation, schema } from '../db';
import type { Bindings } from '../types';
import type { ClubRow } from './club';
import { safeEqual, sha512Hex, unseal } from './crypto';
import { fail } from './http';
import { newId } from './ids';
import { slotStarts } from './bookings';

const DAY = 24 * 60 * 60 * 1000;

export type PaymentsMode = 'test' | 'sandbox' | 'production';

type Account = { mode: 'test' } | { mode: 'sandbox' | 'production'; serverKey: string };

export function liveMode(env: Bindings): boolean {
  return (env.PAYMENTS_MODE ?? 'test').toLowerCase() === 'live';
}

/** Which account a club's player payments go to. */
export async function clubAccount(env: Bindings, club: ClubRow): Promise<Account> {
  if (!liveMode(env)) return { mode: 'test' };
  if (!club.midtransServerKeyEnc) {
    return fail(409, 'This club has not set up online payments yet. Book through the club directly.', 'payments_not_configured');
  }
  const serverKey = await unseal(club.midtransServerKeyEnc, env.PAYMENT_KEY_SECRET);
  return { mode: club.midtransProduction ? 'production' : 'sandbox', serverKey };
}

export function clubPaymentsMode(env: Bindings, club: ClubRow): PaymentsMode {
  if (!liveMode(env) || !club.midtransServerKeyEnc) return 'test';
  return club.midtransProduction ? 'production' : 'sandbox';
}

/** Lob's own account, for subscriptions. */
export function platformAccount(env: Bindings): Account {
  if (!liveMode(env) || !env.MIDTRANS_SERVER_KEY) return { mode: 'test' };
  return {
    mode: env.MIDTRANS_PRODUCTION === 'true' ? 'production' : 'sandbox',
    serverKey: env.MIDTRANS_SERVER_KEY,
  };
}

const snapBase = (mode: 'sandbox' | 'production') =>
  mode === 'production' ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';

const PREFIX = { share: 's', membership: 'm', billing: 'b' } as const;

export async function startPayment(
  db: Db,
  env: Bindings,
  input: {
    account: Account;
    kind: keyof typeof PREFIX;
    refId: string;
    clubId: string;
    user: { id: string; name: string; email: string } | null;
    amountIdr: number;
    description: string;
    returnTo: string;
    expiryMinutes: number;
  },
): Promise<PaymentStart> {
  if (input.amountIdr <= 0) fail(422, 'Nothing to pay.', 'zero_amount');
  const orderId = `${PREFIX[input.kind]}_${input.refId}_${newId(6)}`;
  let redirectUrl: string;
  const appUrl = env.APP_URL.replace(/\/$/, '');
  if (input.account.mode === 'test') {
    redirectUrl = `/pay/test/${orderId}`;
  } else {
    const res = await fetch(`${snapBase(input.account.mode)}/snap/v1/transactions`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${btoa(`${input.account.serverKey}:`)}`,
      },
      body: JSON.stringify({
        transaction_details: { order_id: orderId, gross_amount: input.amountIdr },
        item_details: [
          { id: input.refId.slice(0, 50), price: input.amountIdr, quantity: 1, name: input.description.slice(0, 50) },
        ],
        customer_details: input.user
          ? { first_name: input.user.name.slice(0, 50), email: input.user.email }
          : undefined,
        callbacks: { finish: `${appUrl}/pay/return?order_id=${encodeURIComponent(orderId)}` },
        expiry: { unit: 'minutes', duration: Math.max(5, input.expiryMinutes) },
      }),
    });
    const data = (await res.json().catch(() => ({}))) as { redirect_url?: string; error_messages?: string[] };
    if (!res.ok || !data.redirect_url) {
      console.error('midtrans snap failed', res.status, data.error_messages);
      return fail(502, 'The payment page could not be opened. Try again in a moment.', 'payment_provider');
    }
    redirectUrl = data.redirect_url;
  }
  await db.insert(schema.paymentOrders).values({
    id: orderId,
    kind: input.kind,
    refId: input.refId,
    clubId: input.clubId,
    userId: input.user?.id ?? null,
    amountIdr: input.amountIdr,
    description: input.description,
    status: 'pending',
    provider: input.account.mode === 'test' ? 'test' : 'midtrans',
    redirectUrl,
    returnTo: input.returnTo,
    createdAt: Date.now(),
  });
  return { orderId, redirectUrl, amountIdr: input.amountIdr };
}

/**
 * Applies a payment outcome exactly once. Only a pending order moves, so a
 * repeated notification is harmless.
 */
export async function settleOrder(db: Db, orderId: string, outcome: 'paid' | 'failed', method: string, now = Date.now()) {
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, orderId) });
  if (!order || order.status !== 'pending') return order ?? null;
  const moved = await db
    .update(schema.paymentOrders)
    .set({ status: outcome, paidAt: outcome === 'paid' ? now : null })
    .where(and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.status, 'pending')))
    .returning();
  if (!moved.length || outcome === 'failed') {
    if (outcome === 'failed' && order.kind === 'billing') {
      await db.update(schema.billingOrders).set({ status: 'failed' }).where(eq(schema.billingOrders.id, order.refId));
    }
    return moved[0] ?? order;
  }
  if (order.kind === 'share') await settleShare(db, order, method, now);
  if (order.kind === 'membership') await settleMembership(db, order.refId, now);
  if (order.kind === 'billing') await settleBilling(db, order.refId, now);
  return moved[0];
}

async function settleShare(db: Db, order: typeof schema.paymentOrders.$inferSelect, method: string, now: number) {
  const share = await db.query.shares.findFirst({ where: eq(schema.shares.id, order.refId) });
  if (!share) return;
  const booking = await db.query.bookings.findFirst({ where: eq(schema.bookings.id, share.bookingId) });
  if (!booking) return;
  const seatIsTheirs = share.userId === order.userId || (share.userId === null && share.status === 'pending');
  const lateHost = booking.status === 'expired' && share.status === 'void' && share.userId === order.userId;
  if (!seatIsTheirs || (share.status !== 'pending' && !lateHost)) {
    // The seat lapsed and someone else has it, or it was voided. The money
    // still reached the club, so flag it for a refund instead of losing it.
    await markRefundDue(db, order.id);
    return;
  }
  if (booking.status === 'expired') {
    // The hold ran out while the player was paying. Take the court back if
    // it is still free; otherwise the club owes a refund.
    try {
      await db.batch([
        db.insert(schema.bookingSlots).values(
          slotStarts(booking.startsAt, booking.endsAt).map((slotStart) => ({
            bookingId: booking.id,
            courtId: booking.courtId,
            slotStart,
          })),
        ),
        db.update(schema.bookings).set({ status: 'confirmed', holdExpiresAt: null }).where(eq(schema.bookings.id, booking.id)),
        db
          .update(schema.shares)
          .set({ status: 'pending' })
          .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'void'))),
        db.update(schema.matches).set({ status: 'open' }).where(eq(schema.matches.bookingId, booking.id)),
      ]);
    } catch (err) {
      if (isUniqueViolation(err)) {
        await markRefundDue(db, order.id);
        return;
      }
      throw err;
    }
  } else if (booking.status === 'cancelled') {
    await markRefundDue(db, order.id);
    return;
  }
  await db
    .update(schema.shares)
    .set({ status: 'paid', paidAt: now, method, userId: order.userId ?? share.userId, claimedAt: null })
    .where(eq(schema.shares.id, share.id));
  if (booking.status === 'held' || booking.status === 'expired') {
    await db
      .update(schema.bookings)
      .set({ status: 'confirmed', holdExpiresAt: null })
      .where(eq(schema.bookings.id, booking.id));
  }
}

async function markRefundDue(db: Db, orderId: string) {
  await db
    .update(schema.paymentOrders)
    .set({ description: sqlAppend('(refund due: seat no longer available)') })
    .where(eq(schema.paymentOrders.id, orderId));
}

/** Keeps what was bought in the description and adds why it is owed back. */
const sqlAppend = (suffix: string) => sql`${schema.paymentOrders.description} || ' ' || ${suffix}`;

async function settleMembership(db: Db, membershipId: string, now: number) {
  const m = await db.query.memberships.findFirst({ where: eq(schema.memberships.id, membershipId) });
  if (!m) return;
  // Extend from the end of a running membership, so renewing early loses nothing.
  const current = await db.query.memberships.findFirst({
    where: and(
      eq(schema.memberships.clubId, m.clubId),
      eq(schema.memberships.userId, m.userId),
      eq(schema.memberships.status, 'active'),
      gt(schema.memberships.endsAt, now),
    ),
  });
  const start = current?.endsAt ?? now;
  if (current) {
    await db.update(schema.memberships).set({ status: 'expired' }).where(eq(schema.memberships.id, current.id));
  }
  await db
    .update(schema.memberships)
    .set({ status: 'active', startsAt: current?.startsAt ?? now, endsAt: start + 30 * DAY })
    .where(eq(schema.memberships.id, membershipId));
}

async function settleBilling(db: Db, billingId: string, now: number) {
  const order = await db.query.billingOrders.findFirst({ where: eq(schema.billingOrders.id, billingId) });
  if (!order) return;
  const club = await db.query.clubs.findFirst({ where: eq(schema.clubs.id, order.clubId) });
  if (!club) return;
  const days = order.months === 12 ? 365 : 30 * order.months;
  const from = Math.max(now, club.plan === order.plan ? club.planUntil : now);
  await db.batch([
    db.update(schema.billingOrders).set({ status: 'paid', paidAt: now }).where(eq(schema.billingOrders.id, billingId)),
    db.update(schema.clubs).set({ plan: order.plan, planUntil: from + days * DAY }).where(eq(schema.clubs.id, club.id)),
  ]);
}

/** The server key that signed a notification for this order. */
export async function serverKeyForOrder(db: Db, env: Bindings, orderId: string): Promise<string | null> {
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, orderId) });
  if (!order || order.provider !== 'midtrans') return null;
  if (order.kind === 'billing') return env.MIDTRANS_SERVER_KEY ?? null;
  const club = await db.query.clubs.findFirst({ where: eq(schema.clubs.id, order.clubId) });
  if (!club?.midtransServerKeyEnc) return null;
  return unseal(club.midtransServerKeyEnc, env.PAYMENT_KEY_SECRET);
}

export type MidtransNotification = {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  signature_key?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
};

export async function verifySignature(n: MidtransNotification, serverKey: string): Promise<boolean> {
  if (!n.order_id || !n.status_code || !n.gross_amount || !n.signature_key) return false;
  const expected = await sha512Hex(`${n.order_id}${n.status_code}${n.gross_amount}${serverKey}`);
  return safeEqual(expected, n.signature_key.toLowerCase());
}

/** Midtrans transaction status → our outcome, or null while still pending. */
export function outcomeOf(n: MidtransNotification): 'paid' | 'failed' | null {
  const s = n.transaction_status;
  if (s === 'settlement') return 'paid';
  if (s === 'capture') return n.fraud_status === 'accept' || !n.fraud_status ? 'paid' : null;
  if (s === 'deny' || s === 'cancel' || s === 'expire' || s === 'failure') return 'failed';
  return null;
}
