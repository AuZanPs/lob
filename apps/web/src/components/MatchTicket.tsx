import {
  SPORT_LABEL,
  dateLabel,
  formatIdr,
  levelRangeLabel,
  type BookingDto,
  type ShareDto,
} from '@lob/shared';
import { timeRange } from '../lib/format';
import { Ticket, type TicketLine } from './Ticket';

export function shareTag(s: ShareDto): string {
  switch (s.status) {
    case 'paid':
      return 'Paid';
    case 'pending':
      return s.userId ? 'Owed' : 'Open';
    case 'refund_due':
      return 'Refund due';
    case 'refunded':
      return 'Refunded';
    case 'void':
      return 'Void';
  }
}

export function seatName(s: ShareDto): string {
  const name = s.name ?? (s.userId ? 'Player' : 'Open seat');
  return s.isMine ? `${name} (you)` : name;
}

const STAMP: Record<BookingDto['status'], string> = {
  confirmed: 'Confirmed',
  held: 'Held · pay to confirm',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export function MatchTicket({
  booking,
  print = false,
  clubAddress,
}: {
  booking: Omit<BookingDto, 'inviteCode'>;
  print?: boolean;
  clubAddress?: string | null;
}) {
  const shares = [...booking.shares].sort((a, b) => a.seat - b.seat);
  const lines: TicketLine[] = shares.map((s) => ({
    title: seatName(s),
    value: formatIdr(s.amountIdr),
    tag: shareTag(s),
    strongTag: s.status === 'paid',
  }));
  const owed = Math.max(0, booking.totalIdr - booking.paidIdr);
  const meta = [
    booking.clubName,
    clubAddress ?? null,
    `${booking.courtName} · ${SPORT_LABEL[booking.sport]}`,
    `${dateLabel(booking.date)} · ${timeRange(booking.startMin, booking.durationMin)}`,
    booking.hostName ? `Host · ${booking.hostName}` : null,
    booking.match
      ? `Open match · level ${levelRangeLabel(booking.match.levelMin, booking.match.levelMax)}`
      : null,
  ].filter((l): l is string => Boolean(l));

  return (
    <Ticket
      caption={`Match ticket for ${booking.courtName} at ${booking.clubName}, ${dateLabel(booking.date)}`}
      title="Match ticket"
      meta={meta}
      head={['No', 'Seat', 'Rp']}
      lines={lines}
      totals={[
        ['Total', formatIdr(booking.totalIdr)],
        ['Paid', formatIdr(booking.paidIdr)],
        ['Owed', formatIdr(owed)],
      ]}
      note={booking.note ?? undefined}
      stamp={STAMP[booking.status]}
      thanks={booking.status === 'cancelled' ? 'This game is off.' : 'See you on court.'}
      foot={`Lob · Ref ${booking.id.slice(0, 8)}`}
      print={print}
    />
  );
}
