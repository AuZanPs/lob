import { afterEach, describe, expect, it, vi } from 'vitest';
import { createDb } from '../../src/db';
import { sha512Hex } from '../../src/lib/crypto';
import { settleOrder } from '../../src/lib/payments';
import { call, club, env, jakartaDate, ORIGIN, player } from './helpers';

const date = jakartaDate(3);

async function book(c: Awaited<ReturnType<typeof club>>, who: Awaited<ReturnType<typeof player>>, startMin = 600, split = 2) {
  const res = await who('POST', `/api/clubs/${c.slug}/bookings`, {
    courtId: c.courts[0]!.id,
    date,
    startMin,
    durationMin: 60,
    split,
  });
  expect(res.status).toBe(201);
  return res.data as { booking: { id: string; shares: { id: string; status: string }[] }; payment: { orderId: string; amountIdr: number } };
}

const order = (id: string) =>
  env.DB.prepare('SELECT status, refund_status, refund_reason FROM payment_orders WHERE id = ?').bind(id).first<{
    status: string;
    refund_status: string | null;
    refund_reason: string | null;
  }>();

describe('settling a payment', () => {
  it('is a no-op the second time, through the test page and concurrently', async () => {
    const c = await club();
    const rina = await player('Rina');
    const { booking, payment } = await book(c, rina);

    const first = await rina('POST', `/api/payments/test/${payment.orderId}`, { result: 'paid' });
    const second = await rina('POST', `/api/payments/test/${payment.orderId}`, { result: 'failed' });
    expect(first.data.status).toBe('paid');
    expect(second.data.status).toBe('paid');

    const db = createDb(env.DB);
    const again = await Promise.all([
      settleOrder(db, payment.orderId, 'paid', 'qris'),
      settleOrder(db, payment.orderId, 'paid', 'qris'),
    ]);
    expect(again.every((o) => o?.status === 'paid')).toBe(true);

    const after = await rina('GET', `/api/bookings/${booking.id}`);
    expect(after.data.status).toBe('confirmed');
    expect(after.data.shares.filter((s: { status: string }) => s.status === 'paid')).toHaveLength(1);
    expect((await order(payment.orderId))?.refund_status).toBeNull();
  });

  it('flags two payments for one seat as a duplicate refund', async () => {
    const c = await club();
    const rina = await player('Rina');
    const { booking } = await book(c, rina);
    const hostShare = booking.shares[0]!.id;
    const a = await rina('POST', `/api/shares/${hostShare}/pay`);
    const b = await rina('POST', `/api/shares/${hostShare}/pay`);
    const db = createDb(env.DB);
    await Promise.all([settleOrder(db, a.data.orderId, 'paid', 'qris'), settleOrder(db, b.data.orderId, 'paid', 'qris')]);
    const flags = [await order(a.data.orderId), await order(b.data.orderId)].map((o) => o?.refund_reason);
    expect(flags.sort()).toEqual(['duplicate', null].sort());
  });
});

describe('refunds', () => {
  it('owes a cancelled game back, lists it, and marks it refunded', async () => {
    const c = await club();
    const rina = await player('Rina');
    const { booking, payment } = await book(c, rina);
    await rina('POST', `/api/payments/test/${payment.orderId}`, { result: 'paid' });
    const cancelled = await rina('POST', `/api/bookings/${booking.id}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.data.shares[0].status).toBe('refund_due');

    const list = await c.owner('GET', `/api/admin/clubs/${c.id}/refunds`);
    expect(list.status).toBe(200);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({
      orderId: payment.orderId,
      kind: 'share',
      reason: 'cancelled',
      status: 'due',
      bookingId: booking.id,
      amountIdr: payment.amountIdr,
      playerName: 'Rina',
    });
    const overview = await c.owner('GET', `/api/admin/clubs/${c.id}/overview?date=${date}`);
    expect(overview.data.stats).toMatchObject({ refundsDue: 1, refundsDueIdr: payment.amountIdr });

    const marked = await c.owner('POST', `/api/admin/clubs/${c.id}/refunds/${payment.orderId}/mark-refunded`);
    expect(marked.data).toMatchObject({ status: 'refunded' });
    expect(marked.data.refundedAt).toBeGreaterThan(0);
    const twice = await c.owner('POST', `/api/admin/clubs/${c.id}/refunds/${payment.orderId}/mark-refunded`);
    expect(twice.data.refundedAt).toBe(marked.data.refundedAt);

    const seat = await rina('GET', `/api/bookings/${booking.id}`);
    expect(seat.data.shares[0].status).toBe('refunded');
    const later = await c.owner('GET', `/api/admin/clubs/${c.id}/overview?date=${date}`);
    expect(later.data.stats.refundsDue).toBe(0);
  });

  it('records cash taken at the desk as owed back when the game is cancelled', async () => {
    const c = await club();
    const rina = await player('Rina');
    const { booking } = await book(c, rina, 600, 2);
    const guestSeat = booking.shares[1]!.id;
    expect((await c.owner('POST', `/api/admin/clubs/${c.id}/shares/${guestSeat}/mark-paid`)).status).toBe(200);
    await c.owner('POST', `/api/admin/clubs/${c.id}/bookings/${booking.id}/cancel`);
    const list = await c.owner('GET', `/api/admin/clubs/${c.id}/refunds`);
    expect(list.data).toHaveLength(1);
    expect(list.data[0]).toMatchObject({ reason: 'cancelled', status: 'due', bookingId: booking.id });
    expect(list.data[0].description).toContain('paid at the desk');
  });

  it('owes a payment back when it lands after the court went to someone else', async () => {
    const c = await club();
    const rina = await player('Rina');
    const bayu = await player('Bayu');
    const late = await book(c, rina, 900, 1);
    // Rina's hold runs out while she is on the payment page.
    await env.DB.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').bind(Date.now() - 1000, late.booking.id).run();
    const taken = await book(c, bayu, 900, 1);
    expect(taken.booking.id).not.toBe(late.booking.id);

    await rina('POST', `/api/payments/test/${late.payment.orderId}`, { result: 'paid' });
    expect(await order(late.payment.orderId)).toMatchObject({ status: 'paid', refund_status: 'due', refund_reason: 'seat_lost' });
    const list = await c.owner('GET', `/api/admin/clubs/${c.id}/refunds`);
    expect(list.data[0]).toMatchObject({ orderId: late.payment.orderId, reason: 'seat_lost' });

    // A seat_lost refund leaves the seat alone when marked refunded.
    await c.owner('POST', `/api/admin/clubs/${c.id}/refunds/${late.payment.orderId}/mark-refunded`);
    const share = await env.DB.prepare('SELECT status FROM shares WHERE id = ?').bind(late.booking.shares[0]!.id).first<{ status: string }>();
    expect(share?.status).toBe('void');
  });

  it('takes the court back when a late payment finds it still free', async () => {
    const c = await club();
    const rina = await player('Rina');
    const late = await book(c, rina, 1020, 1);
    await env.DB.prepare('UPDATE bookings SET hold_expires_at = ? WHERE id = ?').bind(Date.now() - 1000, late.booking.id).run();
    await rina('GET', `/api/clubs/${c.slug}/availability?date=${date}`); // runs the release
    await rina('POST', `/api/payments/test/${late.payment.orderId}`, { result: 'paid' });
    const after = await rina('GET', `/api/bookings/${late.booking.id}`);
    expect(after.data.status).toBe('confirmed');
    expect((await order(late.payment.orderId))?.refund_status).toBeNull();
  });
});

describe('live mode', () => {
  const live = { PAYMENTS_MODE: 'live' };
  afterEach(() => vi.restoreAllMocks());

  it('has no test payment page and will not sell a plan without Lob’s key', async () => {
    const c = await club(live);
    const res = await c.owner('GET', '/api/payments/test/b_anything_123456');
    expect(res.status).toBe(404);
    const checkout = await c.owner('POST', `/api/admin/clubs/${c.id}/billing/checkout`, { plan: 'starter', months: 1 });
    expect(checkout.status).toBe(503);
    const orders = await env.DB.prepare("SELECT count(*) AS n FROM payment_orders WHERE club_id = ? AND provider = 'test'")
      .bind(c.id)
      .first<{ n: number }>();
    expect(orders?.n).toBe(0);
  });

  it('refuses player payments at a club without Midtrans keys', async () => {
    const c = await club(live);
    const rina = await player('Rina', live);
    const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
    });
    expect(res.status).toBe(409);
    expect(res.data.code).toBe('payments_not_configured');
  });

  it('settles a signed Midtrans notification once, after checking its status', async () => {
    const SERVER_KEY = 'SB-Mid-server-route-test';
    const c = await club(live);
    expect(
      (await c.owner('PATCH', `/api/admin/clubs/${c.id}/settings`, { midtransServerKey: SERVER_KEY, midtransClientKey: 'SB-Mid-client-x' }))
        .status,
    ).toBe(200);

    let statusCalls = 0;
    let gross = '0.00';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith('https://app.sandbox.midtrans.com/snap/v1/transactions')) {
        return Response.json({ token: 't', redirect_url: 'https://app.sandbox.midtrans.com/snap/v4/redirection/t' });
      }
      if (url.startsWith('https://api.sandbox.midtrans.com/v2/')) {
        statusCalls += 1;
        const orderId = decodeURIComponent(url.split('/v2/')[1]!.replace(/\/status$/, ''));
        return Response.json({ order_id: orderId, status_code: '200', transaction_status: 'settlement', gross_amount: gross });
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const rina = await player('Rina', live);
    const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 2,
    });
    expect(res.status).toBe(201);
    expect(res.data.payment.redirectUrl).toMatch(/^https:\/\/app\.sandbox\.midtrans\.com\//);
    const { orderId, amountIdr } = res.data.payment;
    gross = `${amountIdr}.00`;

    const note = {
      order_id: orderId,
      status_code: '200',
      gross_amount: gross,
      transaction_status: 'settlement',
      payment_type: 'qris',
      signature_key: await sha512Hex(`${orderId}200${gross}${SERVER_KEY}`),
    };
    const notify = (body: unknown) =>
      call(
        new Request(`${ORIGIN}/api/payments/midtrans/notify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
        live,
      );

    expect((await notify({ ...note, signature_key: 'f'.repeat(128) })).status).toBe(401);
    expect((await notify({ ...note, gross_amount: '1.00', signature_key: await sha512Hex(`${orderId}2001.00${SERVER_KEY}`) })).status).toBe(422);

    const [a, b] = await Promise.all([notify(note), notify(note)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect((await notify(note)).status).toBe(200);
    expect(statusCalls).toBeGreaterThanOrEqual(1);
    expect(statusCalls).toBeLessThanOrEqual(2);

    const after = await rina('GET', `/api/bookings/${res.data.booking.id}`);
    expect(after.data.status).toBe('confirmed');
    expect(after.data.shares.filter((s: { status: string }) => s.status === 'paid')).toHaveLength(1);
    expect((await order(orderId))?.refund_status).toBeNull();
  });

  it('waits for Midtrans when its status API is down', async () => {
    const SERVER_KEY = 'SB-Mid-server-route-test';
    const c = await club(live);
    await c.owner('PATCH', `/api/admin/clubs/${c.id}/settings`, { midtransServerKey: SERVER_KEY });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('/snap/v1/transactions')) return Response.json({ redirect_url: 'https://app.sandbox.midtrans.com/x' });
      return new Response('down', { status: 503 });
    });
    const rina = await player('Rina', live);
    const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, {
      courtId: c.courts[0]!.id,
      date,
      startMin: 600,
      durationMin: 60,
      split: 1,
    });
    const { orderId, amountIdr } = res.data.payment;
    const gross = `${amountIdr}.00`;
    const notify = await call(
      new Request(`${ORIGIN}/api/payments/midtrans/notify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: orderId,
          status_code: '200',
          gross_amount: gross,
          transaction_status: 'settlement',
          signature_key: await sha512Hex(`${orderId}200${gross}${SERVER_KEY}`),
        }),
      }),
      live,
    );
    expect(notify.status).toBe(503);
    expect((await order(orderId))?.status).toBe('pending');
  });

  it('frees the court when the payment page cannot open', async () => {
    const c = await club(live);
    await c.owner('PATCH', `/api/admin/clubs/${c.id}/settings`, { midtransServerKey: 'SB-Mid-server-x' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 500 }));
    const rina = await player('Rina', live);
    const body = { courtId: c.courts[0]!.id, date, startMin: 600, durationMin: 60, split: 1 };
    const res = await rina('POST', `/api/clubs/${c.slug}/bookings`, body);
    expect(res.status).toBe(502);
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ redirect_url: 'https://app.sandbox.midtrans.com/x' }));
    const retry = await rina('POST', `/api/clubs/${c.slug}/bookings`, body);
    expect(retry.status).toBe(201);
  });
});
