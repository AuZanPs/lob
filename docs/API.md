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
| POST   | `/api/clubs/:slug/bookings`            | `CreateBookingInput` | `CreateBookingResult`; 409 `slot_taken`   |
| POST   | `/api/clubs/:slug/memberships`         | `{ planId }`         | `PaymentStart`                            |
| GET    | `/api/bookings/:id`                    |                      | `BookingDto` (players and club staff)     |
| POST   | `/api/bookings/:id/cancel`             |                      | `BookingDto`; 409 `too_late`              |
| POST   | `/api/shares/:id/pay`                  |                      | `PaymentStart` (your own pending share)   |
| POST   | `/api/matches/:id/join`                |                      | `{ booking: BookingDto, payment: PaymentStart }`; 409 `full`, 403 `level` |
| POST   | `/api/matches/:id/leave`               |                      | `BookingDto` (unpaid seat only)           |
| GET    | `/api/invites/:bookingId/:code`        |                      | `InviteView`                              |
| POST   | `/api/invites/:bookingId/:code/join`   |                      | `{ booking: BookingDto, payment: PaymentStart }` |

A new booking is `held` until the host's share is paid, then `confirmed`. A
held booking or a claimed seat that is still unpaid after the club's hold time
(15 minutes by default) frees its place again. Other players' shares can be
paid any time before the game; the club sees what is still owed.

## Club admin

Prefix `/api/admin/clubs/:clubId`. The caller must be the club's owner or staff.

| Method | Path                       | Body                          | Returns                            |
| ------ | -------------------------- | ----------------------------- | ---------------------------------- |
| POST   | `/api/clubs`               | `CreateClubInput`             | `MyClub` (starts a 14-day trial)   |
| GET    | `/overview?date=`          |                               | `ClubOverview`                     |
| PATCH  | `/settings`                | `UpdateClubInput`             | `ClubOverview['club']`             |
| GET    | `/courts`                  |                               | `CourtDto[]`                       |
| POST   | `/courts`                  | `CourtInput`                  | `CourtDto`; 403 `plan_limit`       |
| PATCH  | `/courts/:courtId`         | partial `CourtInput`          | `CourtDto`                         |
| GET    | `/price-rules`             |                               | `PriceRuleDto[]`                   |
| PUT    | `/price-rules`             | `{ rules: PriceRuleInput[] }` | `PriceRuleDto[]` (replaces all)    |
| POST   | `/bookings`                | `AdminBookingInput`           | `AdminBookingRow`; 409 `slot_taken`|
| GET    | `/bookings/:id`            |                               | `BookingDto`                       |
| POST   | `/bookings/:id/cancel`     |                               | `AdminBookingRow`                  |
| POST   | `/shares/:id/mark-paid`    |                               | `BookingDto` (cash at the desk)    |
| GET    | `/membership-plans`        |                               | `MembershipPlanDto[]`              |
| POST   | `/membership-plans`        | `MembershipPlanInput`         | `MembershipPlanDto`                |
| PATCH  | `/membership-plans/:id`    | partial `MembershipPlanInput` | `MembershipPlanDto`                |
| GET    | `/members`                 |                               | `MemberRow[]`                      |
| GET    | `/billing`                 |                               | `{ plan: ClubPlanState, orders: BillingOrderDto[] }` |
| POST   | `/billing/checkout`        | `BillingCheckoutInput`        | `PaymentStart`                     |

## Payments

Players pay the club directly: share and membership payments go through the
club's own Midtrans account (keys saved, encrypted, in Settings). Lob's own
subscription is paid through Lob's Midtrans account. Order ids carry a prefix
that says which: `s_` share, `m_` membership, `b_` billing.

| Method | Path                                 | Notes                                           |
| ------ | ------------------------------------ | ----------------------------------------------- |
| POST   | `/api/payments/midtrans/notify`      | Midtrans HTTP notification (signature checked)  |
| GET    | `/api/payments/status/:orderId`      | `{ orderId, status, returnTo }` for the return page |
| GET    | `/api/payments/test/:orderId`        | `MockPayment` (test mode only)                  |
| POST   | `/api/payments/test/:orderId`        | `{ result: 'paid' \| 'failed' }` → `MockPayment` |

**Test mode.** With no Midtrans key configured (or `PAYMENTS_MODE=test`), a
payment's `redirectUrl` is `/pay/test/:orderId`, a page in the web app that
lets you approve or fail the payment. Everything downstream (confirming the
booking, activating a membership or plan) runs the same code a real Midtrans
notification runs.

After Midtrans, the player lands on `/pay/return?order_id=…`, which polls
`/api/payments/status/:orderId` and then sends them to `returnTo`.
