#!/usr/bin/env node
/**
 * End-to-end smoke test against a running local Worker (`pnpm dev:api`) with
 * migrations applied and the demo seed loaded. Payments must be in test mode.
 *
 *   node scripts/smoke.mjs [http://localhost:8787]
 *
 * It signs up two players and an owner, books a split game with an open
 * match, pays the host's share, fills a seat, checks double booking is
 * refused, creates a club, adds a walk-in, cancels a paid game and marks its
 * refund, pays for a plan, and checks sign-in is rate limited.
 */
const BASE = process.argv[2] ?? 'http://localhost:8787';
const ORIGIN = 'http://localhost:5173';
const run = Date.now().toString(36);

function client(ip) {
  const jar = new Map();
  return async function call(method, path, body) {
    const headers = { Origin: ORIGIN };
    // Local `wrangler dev` passes this through; Cloudflare's edge sets it.
    if (ip) headers['CF-Connecting-IP'] = ip;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (jar.size) headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const i = pair.indexOf('=');
      jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const data = await res.json().catch(() => null);
    return { status: res.status, data };
  };
}

let failures = 0;
function check(label, ok, detail) {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}`);
  if (!ok) {
    failures += 1;
    if (detail !== undefined) console.log('     ', JSON.stringify(detail).slice(0, 300));
  }
}

const jakartaDate = (offsetDays) =>
  new Date(Date.now() + 7 * 3_600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);

const host = client();
const guest = client();
const owner = client();

await host('POST', '/api/auth/sign-up/email', { name: 'Smoke Host', email: `host-${run}@example.com`, password: 'password123' });
await guest('POST', '/api/auth/sign-up/email', { name: 'Smoke Guest', email: `guest-${run}@example.com`, password: 'password123' });
await owner('POST', '/api/auth/sign-up/email', { name: 'Smoke Owner', email: `owner-${run}@example.com`, password: 'password123' });
check('signed in', (await host('GET', '/api/me')).status === 200);

const club = await host('GET', '/api/clubs/demo-padel');
check('demo club loads', club.status === 200 && club.data.courts.length > 0, club.data);
const court = club.data.courts.find((c) => c.sport === 'padel');
const date = jakartaDate(3);

const avail = await host('GET', `/api/clubs/demo-padel/availability?date=${date}`);
const slots = avail.data.courts.find((c) => c.courtId === court.id).slots;
const free = slots.find(
  (s, i) => s.state === 'free' && slots[i + 1]?.state === 'free' && slots[i + 2]?.state === 'free' && s.startMin >= 600,
);
check('found a free 90 minutes', Boolean(free));

const booked = await host('POST', '/api/clubs/demo-padel/bookings', {
  courtId: court.id,
  date,
  startMin: free.startMin,
  durationMin: 90,
  split: 4,
  openMatch: { levelMin: 10, levelMax: 70 },
});
check('booking held with four shares', booked.status === 201 && booked.data.booking.status === 'held' && booked.data.booking.shares.length === 4, booked.data);

const again = await guest('POST', '/api/clubs/demo-padel/bookings', {
  courtId: court.id,
  date,
  startMin: free.startMin + 30,
  durationMin: 60,
  split: 1,
});
check('overlapping booking refused', again.status === 409 && again.data.code === 'slot_taken', again.data);

const paid = await host('POST', `/api/payments/test/${booked.data.payment.orderId}`, { result: 'paid' });
check('host share paid', paid.data?.status === 'paid', paid.data);
const after = await host('GET', `/api/bookings/${booked.data.booking.id}`);
check('booking confirmed', after.data.status === 'confirmed', after.data);

const joined = await guest('POST', `/api/matches/${booked.data.booking.match.id}/join`);
check('guest claims a seat', joined.status === 201, joined.data);
await guest('POST', `/api/payments/test/${joined.data.payment.orderId}`, { result: 'paid' });
const filled = await host('GET', `/api/bookings/${booked.data.booking.id}`);
check('two seats paid', filled.data.shares.filter((s) => s.status === 'paid').length === 2, filled.data.shares);

const created = await owner('POST', '/api/clubs', {
  name: `Smoke Club ${run}`,
  city: 'Jakarta',
  sports: ['padel'],
  courtCount: 2,
  basePricePerHour: 200000,
});
check('club created', created.status === 201, created.data);
const clubId = created.data.id;
const courts = await owner('GET', `/api/admin/clubs/${clubId}/courts`);
const walkin = await owner('POST', `/api/admin/clubs/${clubId}/bookings`, {
  courtId: courts.data[0].id,
  date,
  startMin: 600,
  durationMin: 60,
  kind: 'walkin',
  name: 'Desk walk-in',
});
check('walk-in recorded as paid', walkin.status === 201 && walkin.data.paidIdr === 200000, walkin.data);
const overview = await owner('GET', `/api/admin/clubs/${clubId}/overview?date=${date}`);
check('overview counts the walk-in', overview.data.stats.paidIdr === 200000, overview.data.stats);
check('other players cannot open admin', (await guest('GET', `/api/admin/clubs/${clubId}/overview`)).status === 403);

const clubSlug = created.data.slug;
const refundGame = await host('POST', `/api/clubs/${clubSlug}/bookings`, {
  courtId: courts.data[1].id,
  date,
  startMin: 720,
  durationMin: 60,
  split: 2,
});
check('second booking held', refundGame.status === 201, refundGame.data);
const sameAgain = await host('POST', `/api/clubs/${clubSlug}/bookings`, {
  courtId: courts.data[1].id,
  date,
  startMin: 750,
  durationMin: 60,
  split: 1,
});
check('own overlapping hold refused', sameAgain.status === 409 && sameAgain.data.code === 'already_held', sameAgain.data);
await host('POST', `/api/payments/test/${refundGame.data.payment.orderId}`, { result: 'paid' });
const cancelled = await host('POST', `/api/bookings/${refundGame.data.booking.id}/cancel`);
check('paid seat on a cancelled game is refund due', cancelled.data?.shares?.[0]?.status === 'refund_due', cancelled.data);
const refunds = await owner('GET', `/api/admin/clubs/${clubId}/refunds`);
check(
  'club sees the refund',
  refunds.status === 200 && refunds.data[0]?.orderId === refundGame.data.payment.orderId && refunds.data[0].status === 'due',
  refunds.data,
);
const due = await owner('GET', `/api/admin/clubs/${clubId}/overview?date=${date}`);
check('overview counts the refund', due.data.stats.refundsDue === 1 && due.data.stats.refundsDueIdr === refundGame.data.payment.amountIdr, due.data.stats);
const marked = await owner('POST', `/api/admin/clubs/${clubId}/refunds/${refundGame.data.payment.orderId}/mark-refunded`);
check('refund marked', marked.data?.status === 'refunded', marked.data);
const refundedSeat = await host('GET', `/api/bookings/${refundGame.data.booking.id}`);
check('player sees it refunded', refundedSeat.data.shares[0].status === 'refunded', refundedSeat.data.shares);

const checkout = await owner('POST', `/api/admin/clubs/${clubId}/billing/checkout`, { plan: 'starter', months: 1 });
await owner('POST', `/api/payments/test/${checkout.data.orderId}`, { result: 'paid' });
const billing = await owner('GET', `/api/admin/clubs/${clubId}/billing`);
check('plan paid', billing.data.plan.plan === 'starter' && billing.data.orders[0].status === 'paid', billing.data);

// Last, because it spends this address's sign-in budget for a minute.
const guesser = client(`203.0.113.${Math.floor(Math.random() * 250) + 1}`);
let limited = null;
for (let i = 0; i < 30 && !limited; i += 1) {
  const res = await guesser('POST', '/api/auth/sign-in/email', { email: `nobody-${run}@example.com`, password: 'wrong-password' });
  if (res.status === 429) limited = res;
}
check('sign-in is rate limited', limited?.data?.code === 'rate_limited', limited?.data);

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
