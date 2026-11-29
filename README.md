# Lob

Court booking for padel and pickleball clubs in Indonesia. Each club gets its
own booking page, players split the court four ways and pay their seat by QRIS
or e-wallet straight into the club's own Midtrans account, and empty seats
become open matches filtered by level. The club pays a flat monthly price. Lob
takes no commission.

- **Players:** book a court in the browser, split the bill per seat, join open
  matches at their level, buy a membership for member rates, share invites on
  WhatsApp.
- **Clubs:** a day sheet of every court, walk-ins and court blocks from the
  desk, peak and off-peak pricing by the half hour, memberships, payments to
  their own account, and a 14-day trial.

Why it sells, and the pricing, are in [docs/PRODUCT.md](docs/PRODUCT.md). The
API is listed in [docs/API.md](docs/API.md).

## Stack

| Part      | Choice                                                                 |
| --------- | ---------------------------------------------------------------------- |
| Web       | Astro 7 (static) mounting a React 19 SPA, React Router 7, TanStack Query 5, Tailwind CSS 4 |
| API       | Hono on Cloudflare Workers, Better Auth (email and password)           |
| Data      | Cloudflare D1 through Drizzle ORM                                       |
| Payments  | Midtrans Snap (QRIS, GoPay, OVO, ShopeePay, virtual accounts, cards)   |
| Hosting   | One Worker serves the API and the built web app as static assets        |

```
apps/web         the web app (landing, club pages, booking, admin)
apps/api         the Worker: routes, D1 schema, migrations, demo seed
packages/shared  pricing, time and formatting helpers, request schemas, API types
docs/            product notes and the API reference
```

### How double booking is prevented

Every live booking writes one `booking_slots` row per half hour it covers,
with a unique index on `(court_id, slot_start)`. The booking, its slots and its
seat shares are written in a single D1 batch, which is atomic, so two players
racing for the same 19:00 cannot both get it. An unpaid booking holds its slots
for the club's hold time (15 minutes by default) and then frees them; the same
applies to a seat someone claimed but did not pay for. A payment that lands
after its hold lapsed takes the court back if it is still free, and is flagged
for a refund if not.

Open seats are claimed with a single conditional `UPDATE`, which is the lock
for "last seat in the match".

## Run it locally

Needs Node 22 or later and pnpm 10.

```bash
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then put two long random strings in it
pnpm db:migrate:local
pnpm db:seed:local                                 # optional: the demo club at /c/demo-padel
pnpm -F @lob/web build                             # the Worker serves this folder
pnpm dev
```

Open http://localhost:5173. The web dev server proxies `/api` to the Worker on
port 8787.

Payments run in **test mode** locally: every payment opens `/pay/test/:orderId`,
where you approve or fail it. Approving runs the same code a real Midtrans
notification runs, so bookings confirm, memberships start and plans renew.

### Checks

```bash
pnpm typecheck      # every package
pnpm test           # shared pricing and time tests, API unit tests, and API
                    # route tests in the Workers runtime against a local D1
pnpm build          # web build and a Worker dry-run bundle
pnpm -F @lob/api smoke   # end-to-end run against `pnpm dev:api` with the seed loaded
```

## Deploy to Cloudflare

1. Create the database and put its id in `apps/api/wrangler.toml` under
   `[env.production]`:
   ```bash
   cd apps/api
   npx wrangler d1 create lob
   ```
2. Set `APP_URL` under `[env.production.vars]` to your domain.
3. Set the secrets:
   ```bash
   npx wrangler secret put BETTER_AUTH_SECRET --env production    # 32+ random characters
   npx wrangler secret put PAYMENT_KEY_SECRET --env production    # 32+ random characters, keep it safe
   npx wrangler secret put MIDTRANS_SERVER_KEY --env production   # Lob's own account, for subscriptions
   npx wrangler secret put MIDTRANS_PRODUCTION --env production   # "true" once you leave the sandbox
   ```
   `PAYMENT_KEY_SECRET` seals each club's Midtrans server key in D1. Losing or
   changing it means every club has to enter its key again.
4. Set up account mail (verification and password reset) with Cloudflare
   Email Service: onboard a sending domain in the dashboard under Email >
   Email Sending, uncomment the `[[env.production.send_email]]` binding in
   `apps/api/wrangler.toml` and set `EMAIL_FROM` under
   `[env.production.vars]`, for example `"Lob <hello@mail.lob.example>"`.
   With both in place, new players confirm their address before they can
   sign in. Without them, sign-up does not wait and no mail is sent, so do
   this before you open sign-ups.
5. The rate limits (`AUTH_LIMIT` per IP, `ACTION_LIMIT` per account) are
   already in `wrangler.toml`. Their `namespace_id` values are account-wide:
   change them if another Worker on the account uses the same numbers.
6. Apply migrations and deploy:
   ```bash
   pnpm -F @lob/api db:migrate:remote
   pnpm -F @lob/api deploy
   ```
7. In each Midtrans dashboard (Lob's and every club's), set the **Payment
   Notification URL** to `https://<your domain>/api/payments/midtrans/notify`.

Production runs with `PAYMENTS_MODE = "live"`: a club takes online payments
once it saves its Midtrans keys in Settings, and the test payment page is off.

## Payments, in short

- Player payments go to the club's own Midtrans account. Lob never holds them.
- Lob's subscription goes to Lob's Midtrans account.
- Order ids start with `s_` (a seat), `m_` (a membership) or `b_` (a plan), so
  a notification is checked against the right server key. A notification is
  applied only if its SHA-512 signature and amount match, and a payment counts
  as paid only once Midtrans' status API agrees. Settling is idempotent: a
  repeated or concurrent notification changes nothing.
- A paid seat on a cancelled game, a payment that lands after its seat went to
  someone else, and a second payment for the same seat are listed under
  Refunds for the club, which refunds from its Midtrans dashboard (or at the
  desk for cash) and marks each one refunded.
- With `PAYMENTS_MODE = "live"` there is no test payment page, and a club
  without Midtrans keys cannot take online payments.

## Not done yet

- Refunds are tracked, not sent: the club refunds from its Midtrans dashboard
  and marks it done in Lob. Midtrans' refund API is not wired in.
- Account mail covers verification and password reset only; there are no
  booking confirmations or reminders by email yet.
- No WhatsApp Business API: share links open WhatsApp with the message filled
  in, and nothing is sent automatically.
- Interface copy is English only; a Bahasa Indonesia translation is the next
  thing most clubs will ask for.
- Staff accounts beyond the owner, leagues and Americano formats, coaching
  and class bookings, and data export are not built.
