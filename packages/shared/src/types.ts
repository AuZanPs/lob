/** Response shapes of the Lob API. Every endpoint returns JSON. Errors are `{ error: string }`. */
import type { PlanId, Sport } from './constants';
import type { DateKey } from './time';

export type ApiError = { error: string; code?: string };

export type Me = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  level: number | null;
  sport: Sport | null;
};

export type ClubPlanState = {
  plan: PlanId | 'trial';
  /** Unix ms. Bookings stay open until then. */
  activeUntil: number;
  active: boolean;
  courtLimit: number | null;
};

export type CourtDto = {
  id: string;
  name: string;
  sport: Sport;
  indoor: boolean;
  basePricePerHour: number;
  active: boolean;
  sort: number;
};

export type PriceRuleDto = {
  id: string;
  courtId: string | null;
  days: number;
  startMin: number;
  endMin: number;
  pricePerHour: number;
  label: string;
};

export type MembershipPlanDto = {
  id: string;
  name: string;
  priceIdr: number;
  discountPct: number;
  bookingWindowDays: number;
  active: boolean;
};

/** What anyone can see on a club's booking page. */
export type PublicClub = {
  id: string;
  slug: string;
  name: string;
  city: string;
  address: string | null;
  about: string | null;
  whatsapp: string | null;
  utcOffsetMin: number;
  openMin: number;
  closeMin: number;
  bookingWindowDays: number;
  cancelHours: number;
  /** Minutes an unpaid booking or claimed seat keeps its place. */
  holdMinutes: number;
  /** False when the club's subscription lapsed: the page shows, booking is off. */
  acceptingBookings: boolean;
  courts: CourtDto[];
  membershipPlans: MembershipPlanDto[];
  /** The signed-in player's active membership here, if any. */
  myMembership: { planId: string; name: string; discountPct: number; endsAt: number } | null;
};

export type SlotState = 'free' | 'taken' | 'past' | 'closed';

export type AvailabilitySlot = {
  /** Minutes after local midnight. Every slot is 30 minutes. */
  startMin: number;
  state: SlotState;
  /** Hourly rate that applies to this half hour, before any member discount. */
  pricePerHour: number;
  /** Price rule label, such as `Peak`, when one applies. */
  label: string | null;
};

export type Availability = {
  date: DateKey;
  courts: { courtId: string; slots: AvailabilitySlot[] }[];
};

export type ShareStatus = 'pending' | 'paid' | 'refund_due' | 'refunded' | 'void';

export type ShareDto = {
  id: string;
  seat: number;
  userId: string | null;
  name: string | null;
  amountIdr: number;
  status: ShareStatus;
  isMine: boolean;
};

export type BookingStatus = 'held' | 'confirmed' | 'cancelled' | 'expired';
export type BookingSource = 'online' | 'walkin' | 'block';

export type BookingDto = {
  id: string;
  clubId: string;
  clubSlug: string;
  clubName: string;
  clubAddress: string | null;
  /** Hours before the game a host can still cancel a confirmed booking. */
  cancelHours: number;
  courtId: string;
  courtName: string;
  sport: Sport;
  startsAt: number;
  endsAt: number;
  date: DateKey;
  startMin: number;
  durationMin: number;
  status: BookingStatus;
  source: BookingSource;
  totalIdr: number;
  paidIdr: number;
  holdExpiresAt: number | null;
  hostName: string | null;
  isHost: boolean;
  /** Secret part of the invite link `/j/:bookingId/:inviteCode`, shown to the host only. */
  inviteCode: string | null;
  note: string | null;
  shares: ShareDto[];
  match: MatchSummary | null;
};

export type MatchSummary = {
  id: string;
  levelMin: number;
  levelMax: number;
  note: string | null;
  seatsOpen: number;
  status: 'open' | 'full' | 'cancelled';
};

/** An open match listed on a club page. */
export type OpenMatchDto = {
  id: string;
  bookingId: string;
  courtName: string;
  sport: Sport;
  date: DateKey;
  startMin: number;
  durationMin: number;
  startsAt: number;
  levelMin: number;
  levelMax: number;
  note: string | null;
  seats: number;
  seatsOpen: number;
  sharePriceIdr: number;
  players: { name: string; level: number | null }[];
  joined: boolean;
};

/** Returned whenever the next step is a payment page. */
export type PaymentStart = {
  orderId: string;
  /** Midtrans Snap page, or the local test page when payments run in test mode. */
  redirectUrl: string;
  amountIdr: number;
};

export type CreateBookingResult = {
  booking: BookingDto;
  payment: PaymentStart;
};

export type MyClub = {
  id: string;
  slug: string;
  name: string;
  role: 'owner' | 'staff';
};

export type AdminBookingRow = {
  id: string;
  courtId: string;
  startMin: number;
  durationMin: number;
  status: BookingStatus;
  source: BookingSource;
  hostName: string | null;
  hostPhone: string | null;
  totalIdr: number;
  paidIdr: number;
  split: number;
  match: MatchSummary | null;
  note: string | null;
};

export type ClubOverview = {
  club: PublicClub & {
    plan: ClubPlanState;
    holdMinutes: number;
    paymentsConfigured: boolean;
    paymentsMode: 'test' | 'sandbox' | 'production';
    midtransClientKey: string | null;
  };
  date: DateKey;
  bookings: AdminBookingRow[];
  stats: {
    /** Rupiah received for games on this date. */
    paidIdr: number;
    /** Rupiah still owed by players for confirmed games on this date. */
    outstandingIdr: number;
    /** Share of open court time that is booked, 0 to 1. */
    occupancy: number;
    bookings: number;
    openMatches: number;
    /** Payments the club has to send back (any date), and their total. */
    refundsDue: number;
    refundsDueIdr: number;
  };
  week: { date: DateKey; paidIdr: number; occupancy: number }[];
};

export type MemberRow = {
  id: string;
  userId: string;
  name: string;
  email: string;
  planName: string;
  status: 'pending' | 'active' | 'expired';
  endsAt: number | null;
};

export type BillingOrderDto = {
  id: string;
  plan: PlanId;
  months: number;
  amountIdr: number;
  status: 'pending' | 'paid' | 'failed';
  createdAt: number;
  paidAt: number | null;
};

/** The invite page for a private split: `/j/:bookingId/:code`. */
export type InviteView = {
  booking: Omit<BookingDto, 'inviteCode'>;
  seatsOpen: number;
  sharePriceIdr: number;
  joined: boolean;
};

export type MockPayment = {
  orderId: string;
  amountIdr: number;
  description: string;
  status: 'pending' | 'paid' | 'failed';
  returnTo: string;
};

export type PaymentStatusDto = {
  orderId: string;
  status: 'pending' | 'paid' | 'failed';
  returnTo: string;
};

/**
 * A payment the club owes back: a paid seat on a cancelled game, or a payment
 * that arrived after its seat went to someone else.
 */
export type RefundRow = {
  orderId: string;
  kind: 'share' | 'membership';
  amountIdr: number;
  description: string;
  /**
   * `cancelled`: the game was cancelled after this seat was paid.
   * `seat_lost`: the payment landed after the seat or court went to someone else.
   * `duplicate`: the seat was already paid by an earlier payment.
   */
  reason: 'cancelled' | 'seat_lost' | 'duplicate';
  playerName: string | null;
  playerEmail: string | null;
  bookingId: string | null;
  paidAt: number | null;
  status: 'due' | 'refunded';
  refundedAt: number | null;
};
