import { formatIdr, type PaymentStart, type PublicClub } from '@lob/shared';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { CheckIcon } from '../../components/icons';
import { FormError } from '../../components/Field';
import { EmptyState } from '../../components/States';
import { api, errorMessage } from '../../lib/api';
import { signInHref, useSession } from '../../lib/auth';
import { stampDate } from '../../lib/format';

export function MembershipsTab({ club }: { club: PublicClub }) {
  const plans = club.membershipPlans.filter((p) => p.active);
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user);
  const navigate = useNavigate();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  const join = useMutation({
    mutationFn: (planId: string) =>
      api<PaymentStart>(`/api/clubs/${encodeURIComponent(club.slug)}/memberships`, {
        method: 'POST',
        body: { planId },
      }),
    onSuccess: (p) => window.location.assign(p.redirectUrl),
    onError: (err) => {
      setPendingId(null);
      setError(errorMessage(err));
    },
  });

  const mine = club.myMembership;

  return (
    <div className="grid gap-6">
      {mine ? (
        <div className="banner banner--success">
          <CheckIcon />
          <span className="banner__body">
            You are a <strong>{mine.name}</strong> member until {stampDate(mine.endsAt, club.utcOffsetMin)}.
            Your bookings here are {mine.discountPct}% off.
          </span>
        </div>
      ) : null}
      {error ? <FormError>{error}</FormError> : null}
      {plans.length === 0 ? (
        <EmptyState boxed>This club has no memberships yet. Message the club if you play here often.</EmptyState>
      ) : (
        <div className="member-plans">
          {plans.map((p) => {
            const current = mine?.planId === p.id;
            return (
              <article key={p.id} className="plan" aria-labelledby={`mp-${p.id}`}>
                <h3 id={`mp-${p.id}`} className="plan__name">
                  {p.name}
                  {current ? <span className="plan__current">Your plan</span> : null}
                </h3>
                <p className="plan__price">
                  <span className="plan__amount">{formatIdr(p.priceIdr)}</span>
                  <span className="plan__unit">per month</span>
                </p>
                <ul className="plan__features">
                  <li>
                    <CheckIcon size={18} />
                    {p.discountPct > 0 ? `${p.discountPct}% off every booking` : 'Member status at the club'}
                  </li>
                  <li>
                    <CheckIcon size={18} />
                    Book up to {p.bookingWindowDays} days ahead
                  </li>
                </ul>
                <div className="plan__action">
                  <Button
                    variant={current ? 'outline' : 'primary'}
                    block
                    pending={join.isPending && pendingId === p.id}
                    disabled={join.isPending || !club.acceptingBookings}
                    onClick={() => {
                      setError(null);
                      if (!signedIn) {
                        navigate(signInHref(`${location.pathname}${location.search}`));
                        return;
                      }
                      setPendingId(p.id);
                      join.mutate(p.id);
                    }}
                  >
                    {!signedIn ? 'Sign in to join' : current ? 'Renew for another month' : `Join for ${formatIdr(p.priceIdr)}`}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
