/**
 * Lob API: Hono on Cloudflare Workers.
 *
 *   /api/auth/*                    Better Auth (email and password, verification and reset mail)
 *   /api/me, /api/clubs/:slug/*    players: profile, club pages, booking, matches
 *   /api/bookings, shares, matches, invites
 *   /api/clubs                     create a club (starts a trial)
 *   /api/admin/clubs/:clubId/*     club staff: day sheet, courts, pricing, billing
 *   /api/payments/*                Midtrans notifications, status, test mode
 *
 * Everything else is the web app, served from static assets with SPA fallback.
 */
import { Hono } from 'hono';
import { createDb } from './db';
import { createAuth } from './lib/auth';
import { ApiFailure } from './lib/http';
import { releaseLapsed } from './lib/bookings';
import { LIMITED_AUTH_PATHS, limitAuth } from './lib/limits';
import player from './routes/player';
import { admin, createClub } from './routes/admin';
import payments from './routes/payments';
import type { AppContext, Bindings } from './types';

const app = new Hono<AppContext>();

app.use('*', async (c, next) => {
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  await next();
});

app.use('/api/*', async (c, next) => {
  const db = createDb(c.env.DB);
  c.set('db', db);
  c.set('user', null);
  if (!c.req.path.startsWith('/api/auth/') && !c.req.path.startsWith('/api/payments/midtrans/')) {
    const auth = createAuth(db, c.env);
    const session = await auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null);
    if (session?.user) {
      c.set('user', { id: session.user.id, name: session.user.name, email: session.user.email });
    }
  }
  c.header('Cache-Control', 'no-store');
  await next();
});

app.on(['GET', 'POST'], '/api/auth/*', async (c) => {
  if (c.req.method === 'POST' && LIMITED_AUTH_PATHS.includes(c.req.path)) await limitAuth(c.env, c.req.raw);
  return createAuth(c.var.db, c.env).handler(c.req.raw);
});

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api', player);
app.route('/api', createClub);
app.route('/api', payments);
app.route('/api/admin/clubs/:clubId', admin);

app.all('/api/*', (c) => c.json({ error: 'Not found', code: 'not_found' }, 404));

// The web app. `not_found_handling = "single-page-application"` returns the
// shell for client routes.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError((err, c) => {
  if (err instanceof ApiFailure) {
    return c.json({ error: err.message, ...(err.code && { code: err.code }) }, err.status);
  }
  console.error(err);
  return c.json({ error: 'Something went wrong on our side. Try again.', code: 'server_error' }, 500);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(releaseLapsed(createDb(env.DB)));
  },
} satisfies ExportedHandler<Bindings>;
