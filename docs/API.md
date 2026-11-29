# Lob API

Hono on Cloudflare Workers. Every route is under `/api`, takes and returns JSON,
and reports errors as `{ "error": string, "code"?: string }` with a matching
HTTP status. Request bodies are validated with the Zod schemas in
`packages/shared/src/schemas.ts`; response shapes are the types in
`packages/shared/src/types.ts`.

Sessions are Better Auth cookies. In development the web app's Vite server
proxies `/api` to the Worker on port 8787, so the browser only ever talks to
one origin.

## Auth (Better Auth)

| Method | Path                       | Notes                                   |
| ------ | -------------------------- | --------------------------------------- |
| POST   | `/api/auth/sign-up/email`  | `{ name, email, password }`             |
| POST   | `/api/auth/sign-in/email`  | `{ email, password }`                   |
| POST   | `/api/auth/sign-out`       |                                         |
| GET    | `/api/auth/get-session`    | `null` when signed out                  |

The web client uses `createAuthClient` from `better-auth/react`.

## Player

| Method | Path                                   | Body                 | Returns                                   |
| ------ | -------------------------------------- | -------------------- | ----------------------------------------- |
| GET    | `/api/me`                              |                      | `Me` (401 signed out)                     |
| PATCH  | `/api/me`                              | `ProfileInput`       | `Me`                                      |
| GET    | `/api/me/bookings`                     |                      | `{ upcoming: BookingDto[], past: BookingDto[] }` |
| GET    | `/api/me/clubs`                        |                      | `MyClub[]` (clubs the user runs)          |
| GET    | `/api/clubs/:slug`                     |                      | `PublicClub`                              |
| GET    | `/api/clubs/:slug/availability?date=`  |                      | `Availability`                            |
| GET    | `/api/clubs/:slug/matches`             |                      | `OpenMatchDto[]` (upcoming, open)         |
| POST   | `/api/clubs/:slug/bookings`            | `CreateBookingInput` | `CreateBookingResult`; 409 `slot_taken`, `already_held`, `too_many_holds` |
| POST   | `/api/clubs/:slug/memberships`         | `{ planId }`         | `PaymentStart`                            |
| GET    | `/api/bookings/:id`                    |                      | `BookingDto` (players and club staff)     |
| POST   | `/api/bookings/:id/cancel`             |                      | `BookingDto`; 409 `too_late`              |
| POST   | `/api/shares/:id/pay`                  |                      | `PaymentStart` (your own pending share); 409 `cancelled`, `expired`, `past` |
| POST   | `/api/matches/:id/join`                |                      | `{ booking: BookingDto, payment: PaymentStart }`; 409 `full`, 403 `level` |
| POST   | `/api/matches/:id/leave`               |                      | `BookingDto` (unpaid seat only)           |
| GET    | `/api/invites/:bookingId/:code`        |                      | `InviteView`                              |
| POST   | `/api/invites/:bookingId/:code/join`   |                      | `{ booking: BookingDto, payment: PaymentStart }` |

A new booking is `held` until the host's share is paid, then `confirmed`. A
held booking or a claimed seat that is still unpaid after the club's hold time
(`PublicClub.holdMinutes`, 15 by default) frees its place again. Other
players' shares can be paid any time before the game; the club sees what is
still owed.

Booking errors worth handling:

- `slot_taken` (409): someone else holds part of that time.
- `already_held` (409): the same player already holds an overlapping time on
  that court. Send them to My bookings to pay for it.
- `too_many_holds` (409): the player has 3 unpaid bookings at this club.
- `invalid_split` (422): `split` is more than the court's sport seats (4).
- `payments_not_configured` (409): live mode and the club has no Midtrans key.

If the payment page cannot be opened (502 `payment_provider`), the hold is
dropped at once rather than left on the court; joining a match gives the seat
back the same way.

**Availability** covers the club's opening hours. If the hours changed after
games were booked, the grid widens to include those games: their slots read
`taken` (or `past`) and the unbooked half hours outside the new hours read
`closed`. A court that is switched off keeps its bookings; it disappears from
the public page, and the admin overview still lists it (with `active: false`)
on any date where it has a booking.

## Club admin

Prefix `/api/admin/clubs/:clubId`. The caller must be the club's owner or staff.

| Method | Path                       | Body                          | Returns                            |
| ------ | -------------------------- | ----------------------------- | ---------------------------------- |
| POST   | `/api/clubs`               | `CreateClubInput`             | `MyClub` (starts a 14-day trial)   |
| GET    | `/overview?date=`          |                               | `ClubOverview`                     |
| PATCH  | `/settings`                | `UpdateClubInput`             | `ClubOverview['club']`; 403 `owner_only` for Midtrans keys |
| GET    | `/courts`                  |                               | `CourtDto[]`                       |
| POST   | `/courts`                  | `CourtInput`                  | `CourtDto`; 403 `plan_limit`       |
| PATCH  | `/courts/:courtId`         | partial `CourtInput`          | `CourtDto`                         |
| GET    | `/price-rules`             |                               | `PriceRuleDto[]`                   |
| PUT    | `/price-rules`             | `{ rules: PriceRuleInput[] }` | `PriceRuleDto[]` (replaces all)    |
| POST   | `/bookings`                | `AdminBookingInput`           | `AdminBookingRow`; 409 `slot_taken`|
| GET    | `/bookings/:id`            |                               | `BookingDto`                       |
| POST   | `/bookings/:id/cancel`     |                               | `AdminBookingRow`                  |
| POST   | `/shares/:id/mark-paid`    |                               | `BookingDto` (cash at the desk; confirms a held booking); 409 `settled`, `closed` |
| GET    | `/membership-plans`        |                               | `MembershipPlanDto[]`              |
| POST   | `/membership-plans`        | `MembershipPlanInput`         | `MembershipPlanDto`                |
| PATCH  | `/membership-plans/:id`    | partial `MembershipPlanInput` | `MembershipPlanDto`                |
| GET    | `/members`                 |                               | `MemberRow[]`                      |
| GET    | `/billing`                 |                               | `{ plan: ClubPlanState, orders: BillingOrderDto[] }` |
| POST   | `/billing/checkout`        | `BillingCheckoutInput`        | `PaymentStart`; 503 `payments_not_configured` in live mode without Lob's key |
| GET    | `/refunds`                 |                               | `RefundRow[]` (see Refunds)        |
| POST   | `/refunds/:orderId/mark-refunded` |                        | `RefundRow`                        |

## Payments

Players pay the club directly: share and membership payments go through the
club's own Midtrans account (keys saved, encrypted, in Settings). Lob's own
subscription is paid through Lob's Midtrans account. Order ids carry a prefix
that says which: `s_` share, `m_` membership, `b_` billing.

| Method | Path                                 | Notes                                           |
| ------ | ------------------------------------ | ----------------------------------------------- |
| POST   | `/api/payments/midtrans/notify`      | Midtrans HTTP notification (see below)          |
| GET    | `/api/payments/status/:orderId`      | `PaymentStatusDto` for the return page          |
| GET    | `/api/payments/test/:orderId`        | `MockPayment` (test mode only; 404 in live mode) |
| POST   | `/api/payments/test/:orderId`        | `{ result: 'paid' \| 'failed' }` → `MockPayment` (404 in live mode) |

**Notifications.** A notification is applied only when its SHA-512 signature
matches the server key of the account the order was created on and its
`gross_amount` matches the order. Before a payment is treated as paid, the
Worker asks Midtrans' status API (`GET /v2/{order_id}/status`) and goes by
that answer; if Midtrans cannot be reached it answers 503 so Midtrans retries.
An order moves out of `pending` once, by a conditional update, and only the
call that moved it runs the side effects, so a repeated or concurrent
notification is a no-op that still answers 200.

**Test mode.** With `PAYMENTS_MODE=test` (the local default), a
payment's `redirectUrl` is `/pay/test/:orderId`, a page in the web app that
lets you approve or fail the payment. Everything downstream (confirming the
booking, activating a membership or plan) runs the same code a real Midtrans
notification runs.

After Midtrans, the player lands on `/pay/return?order_id=…`, which polls
`/api/payments/status/:orderId` and then sends them to `returnTo`.

## Refunds

A payment becomes a refund the club owes when:

- `cancelled`: its game was cancelled after the seat was paid. The seat shows
  `refund_due` to the player. A seat the desk marked paid in cash gets a
  payment record (`Seat 2, paid at the desk`) so it is listed too.
- `seat_lost`: it landed after the hold ran out and the court or seat went to
  someone else.
- `duplicate`: the seat was already paid by an earlier payment.

Lob does not move the money back: the club refunds from its Midtrans
dashboard (or at the desk) and marks it refunded here.

| Method | Path                                                     | Returns       |
| ------ | -------------------------------------------------------- | ------------- |
| GET    | `/api/admin/clubs/:clubId/refunds`                       | `RefundRow[]`, due first, newest first, up to 200 |
| POST   | `/api/admin/clubs/:clubId/refunds/:orderId/mark-refunded`| `RefundRow`; 404 for another club's order, 409 `not_due` |

Marking a `cancelled` refund also moves the seat to `refunded`; the other
reasons leave the seat alone, since it may now be someone else's. Marking
twice returns the same row. `ClubOverview.stats.refundsDue` and
`refundsDueIdr` count what is still owed, across all dates.

## Account email (Better Auth)

| Method | Path                                   | Body                                   |
| ------ | -------------------------------------- | -------------------------------------- |
| POST   | `/api/auth/request-password-reset`     | `{ email, redirectTo: '/reset-password' }` |
| POST   | `/api/auth/reset-password`             | `{ newPassword, token }`               |
| POST   | `/api/auth/send-verification-email`    | `{ email, callbackURL: '/me' }`        |

Mail goes through the Cloudflare Email Service binding when `EMAIL` and
`EMAIL_FROM` are both configured. Then:

- `sign-up/email` sends a confirmation link and returns `token: null` with no
  session cookie. Pass `callbackURL` (for example `/me`) for where the link
  lands; confirming signs the player in.
- `sign-in/email` for an unconfirmed address answers 403 with code
  `EMAIL_NOT_VERIFIED` and sends a fresh link.
- The reset link opens `/api/auth/reset-password/:token`, which redirects to
  `redirectTo?token=…`. The token works once, for an hour, and resetting
  signs out every other session.

Without mail (local development) the links are printed to the Worker log,
sign-up signs the player straight in, and nothing waits for verification.

## Limits

Through the Workers Rate Limiting binding, counted per Cloudflare location:

| Binding        | Counts                                                                 | Limit       |
| -------------- | ---------------------------------------------------------------------- | ----------- |
| `AUTH_LIMIT`   | sign-in, sign-up, reset and verification mail, per IP                  | 20 a minute |
| `ACTION_LIMIT` | bookings, memberships, seat payments, match and invite joins, plan checkout, per account | 30 a minute |

A limited request gets 429 with code `rate_limited`. Without the bindings
nothing is limited.
