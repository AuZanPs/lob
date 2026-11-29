/**
 * Payments through Midtrans Snap. Players pay the club straight into the
 * club's own Midtrans account (its server key, sealed in D1); clubs pay Lob's
 * subscription through Lob's account. Lob never holds players' money and
 * takes no commission.
 *
 * Test mode replaces the Snap page with `/pay/test/:orderId` in the web app.
 * Approving there runs `settleOrder`, the same code a real notification runs.
 */
import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm';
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
  if (!liveMode(env)) return { mode: 'test' };
  // Without a key, live mode must not fall back to the test page: a club
  // could approve its own plan payment there.
  if (!env.MIDTRANS_SERVER_KEY) {
    return fail(503, 'Plan payments are not available right now. Message Lob to renew.', 'payments_not_configured');
  }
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
  if (!Number.isSafeInteger(input.amountIdr) || input.amountIdr <= 0) fail(422, 'Nothing to pay.', 'zero_amount');
  if (input.account.mode === 'test' && liveMode(env)) {
    // Belt and braces: every account helper already refuses this in live mode.
    return fail(503, 'Online payments are not available right now.', 'payments_not_configured');
  }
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
 * Applies a payment outcome exactly once. The conditional update from
 * `pending` is the gate: only the call that moves the order runs any side
 * effect, so a repeated or concurrent notification for the same order is a
 * no-op.
 */
export async function settleOrder(db: Db, orderId: string, outcome: 'paid' | 'failed', method: string, now = Date.now()) {
  const [order] = await db
    .update(schema.paymentOrders)
    .set({ status: outcome, paidAt: outcome === 'paid' ? now : null })
    .where(and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.status, 'pending')))
    .returning();
  if (!order) {
    return (await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, orderId) })) ?? null;
  }
  if (outcome === 'failed') {
    if (order.kind === 'billing') {
      await db
        .update(schema.billingOrders)
        .set({ status: 'failed' })
        .where(and(eq(schema.billingOrders.id, order.refId), eq(schema.billingOrders.status, 'pending')));
    }
    return order;
  }
  if (order.kind === 'share') await settleShare(db, order, method, now);
  if (order.kind === 'membership') await settleMembership(db, order.refId, now);
  if (order.kind === 'billing') await settleBilling(db, order.refId, now);
  return order;
}

type OrderRow = typeof schema.paymentOrders.$inferSelect;
type RefundReason = NonNullable<OrderRow['refundReason']>;

/** Flags a payment the club has to send back. The first reason recorded wins. */
export const refundDueWrite = (db: Db, orderId: string, reason: RefundReason) =>
  db
    .update(schema.paymentOrders)
    .set({ refundStatus: 'due', refundReason: reason })
    .where(and(eq(schema.paymentOrders.id, orderId), isNull(schema.paymentOrders.refundStatus)));

async function settleShare(db: Db, order: OrderRow, method: string, now: number) {
  const share = await db.query.shares.findFirst({ where: eq(schema.shares.id, order.refId) });
  const booking = share && (await db.query.bookings.findFirst({ where: eq(schema.bookings.id, share.bookingId) }));
  // The money reached the club either way, so anything that cannot become a
  // paid seat is flagged for a refund rather than lost.
  if (!share || !booking || !order.userId) return void (await refundDueWrite(db, order.id, 'seat_lost'));
  if (booking.status === 'cancelled') return refundCancelled(db, order, share.id);

  const theirs = share.userId === order.userId || share.userId === null;
  if (!theirs) return void (await refundDueWrite(db, order.id, 'seat_lost'));
  if (booking.status === 'expired' && !(await revive(db, booking))) {
    return void (await refundDueWrite(db, order.id, 'seat_lost'));
  }

  const name = share.name ?? (await db.query.users.findFirst({ where: eq(schema.users.id, order.userId) }))?.name ?? null;
  // Conditional, like claimSeat: two payments for one seat cannot both land.
  const paid = await db
    .update(schema.shares)
    .set({ status: 'paid', paidAt: now, method, userId: order.userId, name, claimedAt: null })
    .where(
      and(
        eq(schema.shares.id, share.id),
        eq(schema.shares.status, 'pending'),
        or(isNull(schema.shares.userId), eq(schema.shares.userId, order.userId)),
      ),
    )
    .returning();
  if (!paid.length) {
    const fresh = await db.query.shares.findFirst({ where: eq(schema.shares.id, share.id) });
    const reason = fresh?.userId === order.userId && fresh.status === 'paid' ? 'duplicate' : 'seat_lost';
    return void (await refundDueWrite(db, order.id, reason));
  }
  await db
    .update(schema.bookings)
    .set({ status: 'confirmed', holdExpiresAt: null })
    .where(and(eq(schema.bookings.id, booking.id), eq(schema.bookings.status, 'held')));

  // The host may have cancelled between our read and the seat update; the
  // cancel then missed this payment, so flag it here.
  const after = await db.query.bookings.findFirst({ where: eq(schema.bookings.id, booking.id) });
  if (after?.status === 'cancelled') await refundCancelled(db, order, share.id);
}

/** A payment for a game that was called off: the seat shows refund due to the player too. */
async function refundCancelled(db: Db, order: OrderRow, shareId: string) {
  await db.batch([
    refundDueWrite(db, order.id, 'cancelled'),
    db
      .update(schema.shares)
      .set({ status: 'refund_due', userId: order.userId })
      .where(
        and(
          eq(schema.shares.id, shareId),
          inArray(schema.shares.status, ['pending', 'void', 'paid']),
          or(isNull(schema.shares.userId), eq(schema.shares.userId, order.userId ?? '')),
        ),
      ),
  ]);
}

/**
 * The hold ran out while the player was paying. Takes the court back if it
 * is still free. True when the booking is live again, including when a
 * concurrent payment for another seat revived it first.
 */
async function revive(db: Db, booking: typeof schema.bookings.$inferSelect): Promise<boolean> {
  try {
    await db.batch([
      db.insert(schema.bookingSlots).values(
        slotStarts(booking.startsAt, booking.endsAt).map((slotStart) => ({
          bookingId: booking.id,
          courtId: booking.courtId,
          slotStart,
        })),
      ),
      db
        .update(schema.bookings)
        .set({ status: 'confirmed', holdExpiresAt: null })
        .where(and(eq(schema.bookings.id, booking.id), eq(schema.bookings.status, 'expired'))),
      db
        .update(schema.shares)
        .set({ status: 'pending' })
        .where(and(eq(schema.shares.bookingId, booking.id), eq(schema.shares.status, 'void'))),
      db.update(schema.matches).set({ status: 'open' }).where(eq(schema.matches.bookingId, booking.id)),
    ]);
    return true;
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    const now = await db.query.bookings.findFirst({ where: eq(schema.bookings.id, booking.id) });
    return now?.status === 'confirmed';
  }
}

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

/** The Midtrans account an order was created on: its server key and environment. */
export async function accountForOrder(
  db: Db,
  env: Bindings,
  orderId: string,
): Promise<{ serverKey: string; mode: 'sandbox' | 'production' } | null> {
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, orderId) });
  if (!order || order.provider !== 'midtrans') return null;
  if (order.kind === 'billing') {
    if (!env.MIDTRANS_SERVER_KEY) return null;
    return { serverKey: env.MIDTRANS_SERVER_KEY, mode: env.MIDTRANS_PRODUCTION === 'true' ? 'production' : 'sandbox' };
  }
  const club = await db.query.clubs.findFirst({ where: eq(schema.clubs.id, order.clubId) });
  if (!club?.midtransServerKeyEnc) return null;
  return {
    serverKey: await unseal(club.midtransServerKeyEnc, env.PAYMENT_KEY_SECRET),
    mode: club.midtransProduction ? 'production' : 'sandbox',
  };
}

const apiBase = (mode: 'sandbox' | 'production') =>
  mode === 'production' ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';

/**
 * Asks Midtrans for the order's current status. A valid signature proves the
 * notification came from Midtrans, but asking again before we confirm a seat
 * means a replayed or out-of-order notification cannot settle anything the
 * account does not show as paid. Null when Midtrans could not be reached.
 */
export async function fetchStatus(
  account: { serverKey: string; mode: 'sandbox' | 'production' },
  orderId: string,
  fetcher: typeof fetch = fetch,
): Promise<MidtransNotification | null> {
  try {
    const res = await fetcher(`${apiBase(account.mode)}/v2/${encodeURIComponent(orderId)}/status`, {
      headers: { Accept: 'application/json', Authorization: `Basic ${btoa(`${account.serverKey}:`)}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as MidtransNotification;
  } catch {
    return null;
  }
}

/** Midtrans sends amounts as strings like `150000.00`. */
export function amountMatches(grossAmount: string | undefined, amountIdr: number): boolean {
  if (!grossAmount || !/^\d+(\.\d{1,2})?$/.test(grossAmount)) return false;
  return Number(grossAmount) === amountIdr;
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
