import {
  SPORT_LABEL,
  dateLabel,
  formatIdr,
  whatsappLink,
  type BookingDto,
  type PaymentStart,
} from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Button, ButtonAnchor } from '../components/Button';
import { ConfirmDialog } from '../components/Dialog';
import { CalendarAddIcon, ChevronLeftIcon, ClockIcon, CopyIcon, WhatsappIcon } from '../components/icons';
import { MatchTicket } from '../components/MatchTicket';
import { ErrorState, TicketPageSkeleton } from '../components/States';
import { useToast } from '../components/Toast';
import { api, errorMessage, isApiError } from '../lib/api';
import { countdown, timeRange } from '../lib/format';
import { useNow } from '../lib/hooks';
import { downloadIcs } from '../lib/ics';
import { qk } from '../lib/query';
import { Title } from '../components/Title';

export function BookingDetail() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(1000);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const booking = useQuery({
    queryKey: qk.booking(id),
    queryFn: () => api<BookingDto>(`/api/bookings/${encodeURIComponent(id)}`),
    refetchInterval: (q) => (q.state.data?.status === 'held' ? 10_000 : false),
  });

  const pay = useMutation({
    mutationFn: (shareId: string) => api<PaymentStart>(`/api/shares/${shareId}/pay`, { method: 'POST' }),
    onSuccess: (p) => window.location.assign(p.redirectUrl),
    onError: (err) => toast.show(errorMessage(err), 'error'),
  });


  const cancel = useMutation({
    mutationFn: () => api<BookingDto>(`/api/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
    onSuccess: (b) => {
      qc.setQueryData(qk.booking(id), b);
      void qc.invalidateQueries({ queryKey: qk.myBookings });
      if (b.clubSlug) void qc.invalidateQueries({ queryKey: ['club', b.clubSlug] });
      setConfirmCancel(false);
      toast.show('Booking cancelled.');
    },
    onError: (err) => {
      const hours = booking.data?.cancelHours ?? 0;
      setCancelError(
        errorMessage(err, {
          too_late: `Bookings can be cancelled online up to ${hours} ${hours === 1 ? 'hour' : 'hours'} before the game. Message the club if plans change.`,
        }),
      );
    },
  });

  if (booking.isPending) {
    return (
      <div className="page">
        <TicketPageSkeleton />
      </div>
    );
  }
  if (booking.isError) {
    return (
      <div className="page page--narrow">
        <ErrorState
          title={isApiError(booking.error) && booking.error.status === 404 ? 'Booking not found' : undefined}
          error={booking.error}
          onRetry={() => void booking.refetch()}
          retrying={booking.isFetching}
        />
      </div>
    );
  }

  const b = booking.data;
  const myPending = b.shares.find((s) => s.isMine && s.status === 'pending');
  const openSeats = b.shares.filter((s) => !s.userId && s.status === 'pending').length;
  const live = b.status === 'held' || b.status === 'confirmed';
  const upcoming = live && b.endsAt > now;
  const inviteUrl = b.isHost && b.inviteCode ? `${window.location.origin}/j/${b.id}/${b.inviteCode}` : null;
  const share = b.shares.find((s) => !s.userId && s.status === 'pending');
  const sport = SPORT_LABEL[b.sport].toLowerCase();
  const inviteText = inviteUrl
    ? `Join my ${sport} game at ${b.clubName}, ${dateLabel(b.date)} ${timeRange(b.startMin, b.durationMin)}, ${b.courtName}.${share ? ` Your share is ${formatIdr(share.amountIdr)}.` : ''} Take a seat: ${inviteUrl}`
    : '';
  const holdLeft = b.status === 'held' && b.holdExpiresAt ? b.holdExpiresAt - now : null;

  async function copyInvite() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      toast.show('Invite link copied.');
    } catch {
      toast.show('Could not copy. Select the link and copy it.', 'error');
    }
  }

  return (
    <div className="page">
      <Title>{`${b.courtName}, ${dateLabel(b.date)} · Lob`}</Title>
      <Link to="/me" className="back-link">
        <ChevronLeftIcon size={18} />
        My games
      </Link>
      <div className="ticket-page">
        <MatchTicket booking={b} />

        <div className="ticket-actions">
          <div className="grid gap-2">
            <h1 className="page-title">
              {SPORT_LABEL[b.sport]} at {b.clubName}
            </h1>
            <p className="page-sub">
              {dateLabel(b.date)} · {timeRange(b.startMin, b.durationMin)} · {b.courtName}
            </p>
          </div>

          {holdLeft !== null ? (
            <div className="hold">
              <ClockIcon />
              {holdLeft > 0 ? (
                <span className="flex-1">
                  Held for <strong aria-hidden="true">{countdown(holdLeft)}</strong>
                  <span className="sr-only">{Math.ceil(holdLeft / 60_000)} more minutes</span>. Pay your share
                  to confirm the court.
                </span>
              ) : (
                <>
                  <span className="flex-1">The hold has run out. Check whether the court is still yours.</span>
                  <Button size="sm" variant="ghost" pending={booking.isFetching} onClick={() => void booking.refetch()}>
                    Check
                  </Button>
                </>
              )}
            </div>
          ) : null}

          {myPending && live ? (
            <div className="grid gap-2">
              <Button
                variant="primary"
                size="lg"
                pending={pay.isPending}
                onClick={() => pay.mutate(myPending.id)}
              >
                Pay my share, {formatIdr(myPending.amountIdr)}
              </Button>
              <p className="field__hint">QRIS, GoPay, OVO, ShopeePay or bank transfer.</p>
            </div>
          ) : null}

          {inviteUrl && upcoming ? (
            <div className="ticket-actions__group">
              <h2 className="section-title">Invite players</h2>
              <p className="muted text-sm">
                {openSeats > 0
                  ? `${openSeats} ${openSeats === 1 ? 'seat is' : 'seats are'} open. Each friend who opens the link takes a seat and pays their own share.`
                  : 'Every seat is taken. Share the link if someone needs the details.'}
              </p>
              <p className="invite-link">{inviteUrl}</p>
              <div className="flex flex-wrap gap-2">
                <ButtonAnchor
                  href={whatsappLink(inviteText)}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant="primary"
                >
                  <WhatsappIcon />
                  Invite via WhatsApp
                </ButtonAnchor>
                <Button variant="outline" onClick={() => void copyInvite()}>
                  <CopyIcon />
                  Copy link
                </Button>
              </div>
            </div>
          ) : null}

          {upcoming ? (
            <div className="ticket-actions__group">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    downloadIcs({
                      uid: `${b.id}@lob`,
                      title: `${SPORT_LABEL[b.sport]} at ${b.clubName}`,
                      startsAt: b.startsAt,
                      endsAt: b.endsAt,
                      location: [b.courtName, b.clubName, b.clubAddress].filter(Boolean).join(', '),
                      description: `Booked on Lob. ${window.location.origin}/bookings/${b.id}`,
                      url: `${window.location.origin}/bookings/${b.id}`,
                    })
                  }
                >
                  <CalendarAddIcon />
                  Add to calendar
                </Button>
                <Link
                  to={`/c/${b.clubSlug}`}
                  className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4"
                >
                  Club page
                </Link>
              </div>
            </div>
          ) : null}

          {b.isHost && upcoming ? (
            <div className="ticket-actions__group">
              <h2 className="section-title">Cancel</h2>
              <p className="muted text-sm">
                {`You can cancel up to ${b.cancelHours} ${b.cancelHours === 1 ? 'hour' : 'hours'} before the game. The club refunds paid seats.`}
              </p>
              <div>
                <Button
                  variant="danger"
                  onClick={() => {
                    setCancelError(null);
                    setConfirmCancel(true);
                  }}
                >
                  Cancel booking
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onClose={() => setConfirmCancel(false)}
        onConfirm={() => cancel.mutate()}
        title="Cancel this booking?"
        description={`${b.courtName}, ${dateLabel(b.date)} ${timeRange(b.startMin, b.durationMin)}. Every player loses their seat. This cannot be undone.`}
        confirmLabel="Cancel booking"
        pending={cancel.isPending}
        error={cancelError}
      />
    </div>
  );
}
