/**
 * Payment callbacks and the status the return page polls.
 * Midtrans notifications are trusted only when their signature matches the
 * server key of the account the order was created on and the amount matches,
 * and a payment is confirmed only after Midtrans' status API agrees.
 */
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import type { MockPayment, PaymentStatusDto } from '@lob/shared';
import { schema } from '../db';
import { body, fail } from '../lib/http';
import {
  accountForOrder,
  amountMatches,
  fetchStatus,
  liveMode,
  outcomeOf,
  settleOrder,
  verifySignature,
  type MidtransNotification,
} from '../lib/payments';
import { requireUser } from '../lib/session';
import type { AppContext } from '../types';

const app = new Hono<AppContext>();

app.post('/payments/midtrans/notify', async (c) => {
  const db = c.var.db;
  const n = (await c.req.json().catch(() => ({}))) as MidtransNotification;
  if (typeof n.order_id !== 'string' || !n.order_id) return c.json({ ok: false }, 400);
  const account = await accountForOrder(db, c.env, n.order_id);
  if (!account || !(await verifySignature(n, account.serverKey))) return c.json({ ok: false }, 401);
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, n.order_id) });
  if (!order) return c.json({ ok: false }, 404);
  if (!amountMatches(n.gross_amount, order.amountIdr)) return c.json({ ok: false }, 422);
  // Already settled: answer 200 so Midtrans stops retrying.
  if (order.status !== 'pending') return c.json({ ok: true });

  let outcome = outcomeOf(n);
  if (outcome === 'paid') {
    const current = await fetchStatus(account, order.id);
    // Midtrans retries a notification that does not get a 2xx, so an outage
    // on their status API only delays the seat.
    if (!current) return c.json({ ok: false, retry: true }, 503);
    if (current.order_id !== order.id || !amountMatches(current.gross_amount, order.amountIdr)) {
      console.error('midtrans status disagrees with notification', order.id);
      return c.json({ ok: false }, 422);
    }
    outcome = outcomeOf(current);
  }
  if (outcome) await settleOrder(db, order.id, outcome, n.payment_type ?? 'midtrans');
  return c.json({ ok: true });
});

app.get('/payments/status/:orderId', async (c) => {
  const order = await c.var.db.query.paymentOrders.findFirst({
    where: eq(schema.paymentOrders.id, c.req.param('orderId')),
  });
  if (!order) return fail(404, 'Payment not found.', 'not_found');
  const status: PaymentStatusDto = { orderId: order.id, status: order.status, returnTo: order.returnTo };
  return c.json(status);
});

// ─── Test mode ─────────────────────────────────────────────────────────────
// Live mode has no test page: the routes do not exist there.
async function testOrder(c: Parameters<typeof requireUser>[0]) {
  if (liveMode(c.env)) fail(404, 'Not found', 'not_found');
  const user = requireUser(c);
  const order = await c.var.db.query.paymentOrders.findFirst({
    where: eq(schema.paymentOrders.id, c.req.param('orderId')!),
  });
  if (!order || order.provider !== 'test') fail(404, 'Test payment not found.', 'not_found');
  if (order!.userId && order!.userId !== user.id) fail(403, 'This payment belongs to another account.', 'forbidden');
  return order!;
}

const mock = (o: typeof schema.paymentOrders.$inferSelect): MockPayment => ({
  orderId: o.id,
  amountIdr: o.amountIdr,
  description: o.description,
  status: o.status,
  returnTo: o.returnTo,
});

app.get('/payments/test/:orderId', async (c) => c.json(mock(await testOrder(c))));

app.post('/payments/test/:orderId', async (c) => {
  const order = await testOrder(c);
  const { result } = await body(c, z.object({ result: z.enum(['paid', 'failed']) }));
  const settled = await settleOrder(c.var.db, order.id, result, 'test');
  return c.json(mock(settled ?? order));
});

export default app;
