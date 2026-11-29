/**
 * Better Auth, built per request (Workers keep no state between requests).
 * Email and password, with verification and reset mail when the Email
 * binding is configured (lib/email.ts). The web app and the API share one
 * origin, so the session cookie is first-party and `lax` is enough.
 */
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import type { Db } from '../db';
import { schema } from '../db';
import type { Bindings } from '../types';
import { composeMail, mailConfigured, sendMail } from './email';

export function createAuth(db: Db, env: Bindings) {
  const secure = env.APP_URL.startsWith('https://');
  if (secure && (env.BETTER_AUTH_SECRET ?? '').length < 32) {
    throw new Error('BETTER_AUTH_SECRET must be at least 32 characters on an https deployment.');
  }
  const local = env.APP_URL.startsWith('http://localhost');
  const mail = mailConfigured(env);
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
      // An address has to be confirmed before it can sign in, but only where
      // mail can actually arrive. Local development prints the links to the
      // Worker log and lets the player straight in.
      requireEmailVerification: mail,
      autoSignIn: !mail,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        const { text, html } = composeMail({
          heading: 'Reset your password',
          lines: [
            'Someone asked to reset the password for your Lob account.',
            'The link works once and expires in an hour.',
          ],
          action: { label: 'Choose a new password', url },
        });
        await sendMail(env, { to: user.email, subject: 'Reset your Lob password', text, html });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      // Signing in unverified sends a fresh link, so a lost first mail is not a dead end.
      sendOnSignIn: mail,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        const { text, html } = composeMail({
          heading: 'Confirm your email',
          lines: [
            `Hi ${user.name.split(/\s+/)[0] || 'there'}, confirm this address to finish setting up Lob.`,
            'Then book a court, split it with friends, or join an open match at your level. The link expires in a day.',
          ],
          action: { label: 'Confirm email', url },
        });
        await sendMail(env, { to: user.email, subject: 'Confirm your email for Lob', text, html });
      },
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
