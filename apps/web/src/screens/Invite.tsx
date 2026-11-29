import {
  SPORT_LABEL,
  dateLabel,
  formatIdr,
  type BookingDto,
  type InviteView,
  type PaymentStart,
} from '@lob/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Button, ButtonLink } from '../components/Button';
import { CheckCircleIcon, InfoIcon } from '../components/icons';
import { FormError } from '../components/Field';
import { MatchTicket } from '../components/MatchTicket';
import { ErrorState, TicketPageSkeleton } from '../components/States';
import { api, errorMessage, isApiError } from '../lib/api';
import { signInHref, useSession } from '../lib/auth';
import { plural, timeRange } from '../lib/format';
import { qk } from '../lib/query';
import { Title } from '../components/Title';

export function Invite() {
  const { bookingId = '', code = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user);
  const [error, setError] = useState<string | null>(null);

  const invite = useQuery({
    queryKey: qk.invite(bookingId, code),
    queryFn: () =>
      api<InviteView>(`/api/invites/${encodeURIComponent(bookingId)}/${encodeURIComponent(code)}`),
  });

  const join = useMutation({
    mutationFn: () =>
      api<{ booking: BookingDto; payment: PaymentStart }>(
        `/api/invites/${encodeURIComponent(bookingId)}/${encodeURIComponent(code)}/join`,
        { method: 'POST' },
      ),
    onSuccess: (r) => window.location.assign(r.payment.redirectUrl),
    onError: (err) => {
      if (isApiError(err, 'already_joined')) {
        void invite.refetch();
        return;
      }
      if (isApiError(err, 'full')) void invite.refetch();
      setError(errorMessage(err));
    },
  });

  if (invite.isPending) {
    return (
      <div className="page">
        <TicketPageSkeleton />
      </div>
    );
  }
  if (invite.isError) {
    return (
      <div className="page page--narrow">
        <ErrorState
          title={isApiError(invite.error) && invite.error.status === 404 ? 'This invite link does not work' : undefined}
          error={invite.error}
          onRetry={isApiError(invite.error) && invite.error.status === 404 ? undefined : () => void invite.refetch()}
        />
      </div>
    );
  }

  const { booking: b, seatsOpen, sharePriceIdr, joined } = invite.data;
  const off = b.status === 'cancelled' || b.status === 'expired';

  return (
    <div className="page">
      <Title>{`Join ${b.hostName ?? 'a game'} at ${b.clubName} · Lob`}</Title>
      <div className="ticket-page">
        <MatchTicket booking={b} />
        <div className="ticket-actions">
          <div className="grid gap-2">
            <p className="eyebrow">{b.hostName ? `${b.hostName} invited you` : 'You are invited'}</p>
            <h1 className="page-title">
              {SPORT_LABEL[b.sport]} at {b.clubName}
            </h1>
            <p className="page-sub">
              {dateLabel(b.date)} · {timeRange(b.startMin, b.durationMin)} · {b.courtName}
            </p>
          </div>
          {joined ? (
            <div className="grid gap-3">
              <p className="banner banner--success">
                <CheckCircleIcon />
                <span className="banner__body">You have a seat in this game.</span>
              </p>
              <ButtonLink to={`/bookings/${b.id}`} variant="primary" size="lg">
                See your ticket
              </ButtonLink>
            </div>
          ) : off ? (
            <p className="banner">
              <InfoIcon />
              <span className="banner__body">This game is no longer on. Ask the host for a new link.</span>
            </p>
          ) : seatsOpen === 0 ? (
            <p className="banner">
              <InfoIcon />
              <span className="banner__body">Every seat in this game has been taken.</span>
            </p>
          ) : (
            <div className="grid gap-3">
              <p className="muted">
                {plural(seatsOpen, 'seat')} open. Your share is {formatIdr(sharePriceIdr)}, paid by
                QRIS, GoPay, OVO, ShopeePay or bank transfer.
              </p>
              <Button
                variant="primary"
                size="lg"
                pending={join.isPending}
                onClick={() => {
                  setError(null);
                  if (!signedIn) {
                    navigate(signInHref(location.pathname));
                    return;
                  }
                  join.mutate();
                }}
              >
                {signedIn ? `Take a seat for ${formatIdr(sharePriceIdr)}` : 'Sign in to take a seat'}
              </Button>
              {error ? <FormError>{error}</FormError> : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
