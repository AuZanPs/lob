/**
 * Rate limits through the Workers Rate Limiting binding. Counts are kept per
 * Cloudflare location and are approximate, which is fine for a fence against
 * password guessing and hold hoarding. Both bindings are optional: without
 * them (a bare local setup) nothing is limited.
 */
import type { Bindings } from '../types';
import { fail } from './http';

async function check(binding: RateLimit | undefined, key: string) {
  if (!binding) return;
  // A limiter outage should not take bookings down with it.
  const { success } = await binding.limit({ key }).catch(() => ({ success: true }));
  if (!success) fail(429, 'Too many tries in a short time. Wait a minute and try again.', 'rate_limited');
}

/** Cloudflare sets this header at the edge; a client cannot forge it there. */
export const clientIp = (req: Request) => req.headers.get('CF-Connecting-IP') ?? 'unknown';

/** Sign-in, sign-up and account mail, per IP. */
export const limitAuth = (env: Bindings, req: Request) => check(env.AUTH_LIMIT, `auth:${clientIp(req)}`);

/** Bookings, joins and payment starts, per account. */
export const limitAction = (env: Bindings, userId: string) => check(env.ACTION_LIMIT, `act:${userId}`);

/** Better Auth endpoints that guess passwords or send mail. */
export const LIMITED_AUTH_PATHS = [
  '/api/auth/sign-in/email',
  '/api/auth/sign-up/email',
  '/api/auth/request-password-reset',
  '/api/auth/reset-password',
  '/api/auth/send-verification-email',
];
