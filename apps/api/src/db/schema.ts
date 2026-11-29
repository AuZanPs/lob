/**
 * D1 (SQLite) schema. Times are Unix milliseconds. Money is whole rupiah.
 *
 * Double booking is prevented by the database, not by application locks:
 * every booking writes one `booking_slots` row per half hour it covers, and
 * `(court_id, slot_start)` is unique. The booking, its slots and its shares
 * are written in one D1 batch, which is atomic, so two players racing for the
 * same 19:00 can never both win.
 */
import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

const ts = (name: string) => integer(name, { mode: 'timestamp_ms' });
const NOW_MS = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;

// ─── Better Auth tables ────────────────────────────────────────────────────
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  phone: text('phone'),
  /** Player level in tenths (35 = 3.5). */
  level: integer('level'),
  sport: text('sport', { enum: ['padel', 'pickleball'] }),
  createdAt: ts('created_at').notNull().default(NOW_MS),
  updatedAt: ts('updated_at').notNull().default(NOW_MS),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiresAt: ts('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: ts('created_at').notNull().default(NOW_MS),
    updatedAt: ts('updated_at').notNull().default(NOW_MS),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: ts('access_token_expires_at'),
    refreshTokenExpiresAt: ts('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: ts('created_at').notNull().default(NOW_MS),
    updatedAt: ts('updated_at').notNull().default(NOW_MS),
  },
  (t) => [index('accounts_user_idx').on(t.userId)],
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: ts('expires_at').notNull(),
    createdAt: ts('created_at').default(NOW_MS),
    updatedAt: ts('updated_at').default(NOW_MS),
  },
  (t) => [index('verifications_identifier_idx').on(t.identifier)],
);

// ─── Clubs ─────────────────────────────────────────────────────────────────
export const clubs = sqliteTable('clubs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  address: text('address'),
  about: text('about'),
  whatsapp: text('whatsapp'),
  utcOffsetMin: integer('utc_offset_min').notNull().default(420),
  openMin: integer('open_min').notNull().default(360),
  closeMin: integer('close_min').notNull().default(1440),
  holdMinutes: integer('hold_minutes').notNull().default(15),
  cancelHours: integer('cancel_hours').notNull().default(24),
  bookingWindowDays: integer('booking_window_days').notNull().default(14),
  plan: text('plan', { enum: ['trial', 'starter', 'club', 'venue'] })
    .notNull()
    .default('trial'),
  planUntil: integer('plan_until').notNull(),
  /** AES-GCM sealed with PAYMENT_KEY_SECRET; never returned to the browser. */
  midtransServerKeyEnc: text('midtrans_server_key_enc'),
  midtransClientKey: text('midtrans_client_key'),
  midtransProduction: integer('midtrans_production', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
});

export const clubStaff = sqliteTable(
  'club_staff',
  {
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'staff'] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.clubId, t.userId] }), index('club_staff_user_idx').on(t.userId)],
);

export const courts = sqliteTable(
  'courts',
  {
    id: text('id').primaryKey(),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    sport: text('sport', { enum: ['padel', 'pickleball'] }).notNull(),
    indoor: integer('indoor', { mode: 'boolean' }).notNull().default(true),
    basePricePerHour: integer('base_price_per_hour').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('courts_club_idx').on(t.clubId)],
);

export const priceRules = sqliteTable(
  'price_rules',
  {
    id: text('id').primaryKey(),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    courtId: text('court_id').references(() => courts.id, { onDelete: 'cascade' }),
    days: integer('days').notNull(),
    startMin: integer('start_min').notNull(),
    endMin: integer('end_min').notNull(),
    pricePerHour: integer('price_per_hour').notNull(),
    label: text('label').notNull(),
    sort: integer('sort').notNull().default(0),
  },
  (t) => [index('price_rules_club_idx').on(t.clubId)],
);

// ─── Bookings ──────────────────────────────────────────────────────────────
export const bookings = sqliteTable(
  'bookings',
  {
    id: text('id').primaryKey(),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    courtId: text('court_id')
      .notNull()
      .references(() => courts.id, { onDelete: 'cascade' }),
    hostUserId: text('host_user_id').references(() => users.id, { onDelete: 'set null' }),
    hostName: text('host_name'),
    hostPhone: text('host_phone'),
    startsAt: integer('starts_at').notNull(),
    endsAt: integer('ends_at').notNull(),
    status: text('status', { enum: ['held', 'confirmed', 'cancelled', 'expired'] }).notNull(),
    source: text('source', { enum: ['online', 'walkin', 'block'] }).notNull(),
    totalIdr: integer('total_idr').notNull(),
    split: integer('split').notNull().default(1),
    holdExpiresAt: integer('hold_expires_at'),
    inviteCode: text('invite_code').notNull(),
    note: text('note'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [
    index('bookings_club_time_idx').on(t.clubId, t.startsAt),
    index('bookings_host_idx').on(t.hostUserId),
    index('bookings_hold_idx').on(t.status, t.holdExpiresAt),
  ],
);

/** One row per half hour a live booking covers. Deleted when the booking is cancelled or expires. */
export const bookingSlots = sqliteTable(
  'booking_slots',
  {
    bookingId: text('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    courtId: text('court_id').notNull(),
    slotStart: integer('slot_start').notNull(),
  },
  (t) => [
    uniqueIndex('booking_slots_court_slot_uq').on(t.courtId, t.slotStart),
    index('booking_slots_booking_idx').on(t.bookingId),
  ],
);

/** A player's part of the bill. Seat 1 is the host. */
export const shares = sqliteTable(
  'shares',
  {
    id: text('id').primaryKey(),
    bookingId: text('booking_id')
      .notNull()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    seat: integer('seat').notNull(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    name: text('name'),
    amountIdr: integer('amount_idr').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'refund_due', 'refunded', 'void'] })
      .notNull()
      .default('pending'),
    /** When a player claimed this seat; an unpaid claim lapses after the club's hold time. */
    claimedAt: integer('claimed_at'),
    paidAt: integer('paid_at'),
    method: text('method'),
  },
  (t) => [
    uniqueIndex('shares_booking_seat_uq').on(t.bookingId, t.seat),
    index('shares_user_idx').on(t.userId),
  ],
);

export const matches = sqliteTable(
  'matches',
  {
    id: text('id').primaryKey(),
    bookingId: text('booking_id')
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: 'cascade' }),
    clubId: text('club_id').notNull(),
    levelMin: integer('level_min').notNull(),
    levelMax: integer('level_max').notNull(),
    note: text('note'),
    status: text('status', { enum: ['open', 'full', 'cancelled'] }).notNull(),
    startsAt: integer('starts_at').notNull(),
  },
  (t) => [index('matches_club_time_idx').on(t.clubId, t.status, t.startsAt)],
);

// ─── Memberships ───────────────────────────────────────────────────────────
export const membershipPlans = sqliteTable(
  'membership_plans',
  {
    id: text('id').primaryKey(),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceIdr: integer('price_idr').notNull(),
    discountPct: integer('discount_pct').notNull(),
    bookingWindowDays: integer('booking_window_days').notNull(),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
  },
  (t) => [index('membership_plans_club_idx').on(t.clubId)],
);

export const memberships = sqliteTable(
  'memberships',
  {
    id: text('id').primaryKey(),
    planId: text('plan_id')
      .notNull()
      .references(() => membershipPlans.id, { onDelete: 'cascade' }),
    clubId: text('club_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: text('status', { enum: ['pending', 'active', 'expired'] }).notNull(),
    startsAt: integer('starts_at'),
    endsAt: integer('ends_at'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('memberships_club_user_idx').on(t.clubId, t.userId)],
);

// ─── Payments ──────────────────────────────────────────────────────────────
/**
 * Every payment attempt. `kind` says what the order pays for and `refId`
 * points at it (a share, a membership or a billing order). The order id is
 * what Midtrans echoes back in its notification.
 */
export const paymentOrders = sqliteTable(
  'payment_orders',
  {
    id: text('id').primaryKey(),
    kind: text('kind', { enum: ['share', 'membership', 'billing'] }).notNull(),
    refId: text('ref_id').notNull(),
    clubId: text('club_id').notNull(),
    userId: text('user_id'),
    amountIdr: integer('amount_idr').notNull(),
    description: text('description').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'failed'] }).notNull(),
    /** `cash` records money taken at the desk, so a cancelled game can owe it back. */
    provider: text('provider', { enum: ['midtrans', 'test', 'cash'] }).notNull(),
    redirectUrl: text('redirect_url'),
    returnTo: text('return_to').notNull(),
    createdAt: integer('created_at').notNull(),
    paidAt: integer('paid_at'),
    /**
     * Set when the club owes this payment back. Lob never moves the money:
     * the club refunds from its own Midtrans dashboard (or at the desk) and
     * marks it refunded.
     */
    refundStatus: text('refund_status', { enum: ['due', 'refunded'] }),
    refundReason: text('refund_reason', { enum: ['cancelled', 'seat_lost', 'duplicate'] }),
    refundedAt: integer('refunded_at'),
  },
  (t) => [
    index('payment_orders_ref_idx').on(t.kind, t.refId),
    index('payment_orders_refund_idx').on(t.clubId, t.refundStatus),
  ],
);

export const billingOrders = sqliteTable(
  'billing_orders',
  {
    id: text('id').primaryKey(),
    clubId: text('club_id')
      .notNull()
      .references(() => clubs.id, { onDelete: 'cascade' }),
    plan: text('plan', { enum: ['starter', 'club', 'venue'] }).notNull(),
    months: integer('months').notNull(),
    amountIdr: integer('amount_idr').notNull(),
    status: text('status', { enum: ['pending', 'paid', 'failed'] }).notNull(),
    createdAt: integer('created_at').notNull(),
    paidAt: integer('paid_at'),
  },
  (t) => [index('billing_orders_club_idx').on(t.clubId)],
);
