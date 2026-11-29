/**
 * Better Auth, built per request (Workers keep no state between requests).
 * Email and password only; the web app and the API share one origin, so the
 * session cookie is first-party and `lax` is enough.
 */
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Db } from '../db';
import { schema } from '../db';
import type { Bindings } from '../types';

export function createAuth(db: Db, env: Bindings) {
  const secure = env.APP_URL.startsWith('https://');
  if (secure && (env.BETTER_AUTH_SECRET ?? '').length < 32) {
    throw new Error('BETTER_AUTH_SECRET must be at least 32 characters on an https deployment.');
  }
  const local = env.APP_URL.startsWith('http://localhost');
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'sqlite',
      schema: {
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_URL,
    basePath: '/api/auth',
    trustedOrigins: [env.APP_URL, ...(local ? ['http://localhost:5173', 'http://localhost:8787'] : [])],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    rateLimit: { enabled: !local, window: 60, max: 30 },
    advanced: {
      useSecureCookies: secure,
      cookiePrefix: 'lob',
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
