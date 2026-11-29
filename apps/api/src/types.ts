import type { Db } from './db';

export type Bindings = {
  DB: D1Database;
  /** The built web app (apps/web/dist), served with SPA fallback. */
  ASSETS: Fetcher;
  /** Public origin of the app, e.g. https://lob.example. Also Better Auth's base URL. */
  APP_URL: string;
  BETTER_AUTH_SECRET: string;
  /** Seals clubs' Midtrans server keys at rest. At least 32 characters. */
  PAYMENT_KEY_SECRET: string;
  /** `test` (default): every payment is approved on a local test page. `live`: Midtrans only. */
  PAYMENTS_MODE?: string;
  /** Lob's own Midtrans account, for club subscriptions. */
  MIDTRANS_SERVER_KEY?: string;
  MIDTRANS_PRODUCTION?: string;
  /** Cloudflare Email Service. Mail is sent only when both are set. */
  EMAIL?: SendEmail;
  /** Sender, e.g. `Lob <hello@mail.lob.example>`, on a domain onboarded to Email Sending. */
  EMAIL_FROM?: string;
  /** Per-IP limit for sign-in, sign-up and account mail. Optional. */
  AUTH_LIMIT?: RateLimit;
  /** Per-account limit for bookings, joins and payment starts. Optional. */
  ACTION_LIMIT?: RateLimit;
};

export type SessionUser = { id: string; name: string; email: string };

export type AppContext = {
  Bindings: Bindings;
  Variables: {
    db: Db;
    user: SessionUser | null;
  };
};
