/**
 * Payment callbacks and the status the return page polls.
 * Midtrans notifications are trusted only when their signature matches the
 * server key of the account the order was created on, and the amount matches.
 */
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import type { MockPayment } from '@lob/shared';
import { schema } from '../db';
import { body, fail } from '../lib/http';
import {
  outcomeOf,
  serverKeyForOrder,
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
  if (!n.order_id) return c.json({ ok: false }, 400);
  const key = await serverKeyForOrder(db, c.env, n.order_id);
  if (!key || !(await verifySignature(n, key))) return c.json({ ok: false }, 401);
  const order = await db.query.paymentOrders.findFirst({ where: eq(schema.paymentOrders.id, n.order_id) });
  if (!order) return c.json({ ok: false }, 404);
  if (Math.round(Number(n.gross_amount)) !== order.amountIdr) return c.json({ ok: false }, 422);
  const outcome = outcomeOf(n);
  if (outcome) await settleOrder(db, order.id, outcome, n.payment_type ?? 'midtrans');
  return c.json({ ok: true });
});

app.get('/payments/status/:orderId', async (c) => {
  const order = await c.var.db.query.paymentOrders.findFirst({
    where: eq(schema.paymentOrders.id, c.req.param('orderId')),
  });
  if (!order) fail(404, 'Payment not found.', 'not_found');
  return c.json({ orderId: order!.id, status: order!.status, returnTo: order!.returnTo });
});

// ─── Test mode ─────────────────────────────────────────────────────────────
async function testOrder(c: Parameters<typeof requireUser>[0]) {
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
