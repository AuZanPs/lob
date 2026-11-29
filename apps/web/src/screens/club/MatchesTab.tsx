import {
  SPORT_LABEL,
  dateLabel,
  formatIdr,
  levelLabel,
  levelRangeLabel,
  minutesLabel,
  whatsappLink,
  type BookingDto,
  type Me,
  type OpenMatchDto,
  type PaymentStart,
  type PublicClub,
  type Sport,
} from '@lob/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Badge, Button, ButtonAnchor, ButtonLink, chip } from '../../components/Button';
import { WhatsappIcon } from '../../components/icons';
import { EmptyState, ErrorState, Skeleton } from '../../components/States';
import { useToast } from '../../components/Toast';
import { api, errorMessage, isApiError } from '../../lib/api';
import { signInHref, useSession } from '../../lib/auth';
import { initials, plural, sportsOf, timeRange } from '../../lib/format';
import { qk } from '../../lib/query';

export function MatchesTab({ club, onBook }: { club: PublicClub; onBook: () => void }) {
  const { data: session } = useSession();
  const signedIn = Boolean(session?.user);
  const me = useQuery({
    queryKey: qk.me,
    queryFn: () => api<Me>('/api/me'),
    enabled: signedIn,
    staleTime: 60_000,
  });
  const matches = useQuery({
    queryKey: qk.matches(club.slug),
    queryFn: () => api<OpenMatchDto[]>(`/api/clubs/${encodeURIComponent(club.slug)}/matches`),
    refetchInterval: 60_000,
  });
  const sports = sportsOf(club.courts);
  const [sport, setSport] = useState<Sport | 'all'>('all');
  const [atMyLevel, setAtMyLevel] = useState(false);
  const myLevel = me.data?.level ?? null;

  if (matches.isPending) {
    return (
      <div className="match-list" role="status" aria-label="Loading open matches">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-48 w-full" />
        ))}
      </div>
    );
  }
  if (matches.isError) {
    return <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />;
  }

  const list = matches.data.filter(
    (m) =>
      (sport === 'all' || m.sport === sport) &&
      (!atMyLevel || myLevel == null || (myLevel >= m.levelMin && myLevel <= m.levelMax)),
  );

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-2">
        {sports.length > 1
          ? (['all', ...sports] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={chip()}
                aria-pressed={sport === s}
                onClick={() => setSport(s)}
              >
                {s === 'all' ? 'All sports' : SPORT_LABEL[s]}
              </button>
            ))
          : null}
        {myLevel != null ? (
          <button
            type="button"
            className={chip()}
            aria-pressed={atMyLevel}
            onClick={() => setAtMyLevel((v) => !v)}
          >
            At my level ({levelLabel(myLevel)})
          </button>
        ) : signedIn ? (
          <Link to="/me/profile" className="text-sm font-semibold underline underline-offset-4">
            Set your level to filter matches
          </Link>
        ) : null}
      </div>

      {list.length === 0 ? (
        <EmptyState
          title={matches.data.length ? 'No matches fit these filters' : 'No open matches right now'}
          action={
            <Button variant="primary" shape="pill" onClick={onBook}>
              Book a court
            </Button>
          }
        >
          Book a court and open your empty seats, and players at your level can join you.
        </EmptyState>
      ) : (
        <div className="match-list">
          {list.map((m) => (
            <MatchCard key={m.id} club={club} match={m} myLevel={myLevel} signedIn={signedIn} />
          ))}
        </div>
      )}
    </div>
  );
}

function MatchCard({
  club,
  match,
  myLevel,
  signedIn,
}: {
  club: PublicClub;
  match: OpenMatchDto;
  myLevel: number | null;
  signedIn: boolean;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const outside = myLevel != null && (myLevel < match.levelMin || myLevel > match.levelMax);

  const join = useMutation({
    mutationFn: () =>
      api<{ booking: BookingDto; payment: PaymentStart }>(`/api/matches/${match.id}/join`, {
        method: 'POST',
      }),
    onSuccess: (r) => window.location.assign(r.payment.redirectUrl),
    onError: (err) => {
      if (isApiError(err, 'full')) {
        toast.show('That match just filled up.', 'error');
        void qc.invalidateQueries({ queryKey: qk.matches(club.slug) });
        return;
      }
      if (isApiError(err, 'level')) {
        setError(`This match is for level ${levelRangeLabel(match.levelMin, match.levelMax)}.`);
        return;
      }
      setError(errorMessage(err));
    },
  });

  const url = `${window.location.origin}/c/${club.slug}?tab=matches`;
  const waText = `Open ${SPORT_LABEL[match.sport].toLowerCase()} match at ${club.name}, ${dateLabel(match.date)} ${minutesLabel(match.startMin)}, level ${levelRangeLabel(match.levelMin, match.levelMax)}, ${plural(match.seatsOpen, 'seat')} left: ${url}`;
  const filled = match.players.length;
  const openSeats = Math.max(0, match.seats - filled);

  return (
    <article className="match" aria-labelledby={`match-${match.id}`}>
      <div className="match__top">
        <div>
          <h3 id={`match-${match.id}`} className="match__when">
            {dateLabel(match.date)} · {timeRange(match.startMin, match.durationMin)}
          </h3>
          <p className="muted text-sm">
            {match.courtName} · {SPORT_LABEL[match.sport]}
          </p>
        </div>
        <Badge tone="outline">Level {levelRangeLabel(match.levelMin, match.levelMax)}</Badge>
      </div>

      <ul className="match__players" aria-label="Players">
        {match.players.map((p, i) => (
          <li key={`${p.name}-${i}`}>
            <span className="avatar">{initials(p.name)}</span>
            <span className="match__player">
              {p.name}
              <small>{p.level != null ? levelLabel(p.level) : 'No level'}</small>
            </span>
          </li>
        ))}
        {Array.from({ length: openSeats }, (_, i) => (
          <li key={`open-${i}`}>
            <span className="avatar avatar--open" aria-hidden="true">
              +
            </span>
            <span className="match__player muted">Open seat</span>
          </li>
        ))}
      </ul>

      {match.note ? <p className="match__note">“{match.note}”</p> : null}

      <div className="match__foot">
        <p className="match__price">
          <strong>{formatIdr(match.sharePriceIdr)}</strong>
          <span className="muted"> per seat · {plural(match.seatsOpen, 'seat')} left</span>
        </p>
        <div className="match__actions">
          <ButtonAnchor
            href={whatsappLink(waText)}
            target="_blank"
            rel="noopener noreferrer"
            variant="ghost"
            size="md"
            aria-label="Share on WhatsApp"
          >
            <WhatsappIcon />
            <span className="max-sm:sr-only">Share</span>
          </ButtonAnchor>
          {match.joined ? (
            <ButtonLink to={`/bookings/${match.bookingId}`} variant="outline">
              You are in · View
            </ButtonLink>
          ) : (
            <Button
              variant="primary"
              pending={join.isPending}
              disabled={match.seatsOpen === 0 || !club.acceptingBookings}
              onClick={() => {
                setError(null);
                if (!signedIn) {
                  navigate(signInHref(`${location.pathname}${location.search}`));
                  return;
                }
                join.mutate();
              }}
            >
              {match.seatsOpen === 0 ? 'Full' : signedIn ? 'Join and pay' : 'Sign in to join'}
            </Button>
          )}
        </div>
      </div>
      {outside && !match.joined ? (
        <p className="field__hint">Your level is {levelLabel(myLevel ?? 0)}, outside this match’s range.</p>
      ) : null}
      {error ? (
        <p className="field__error" role="alert">
          {error}
        </p>
      ) : null}
    </article>
  );
}
