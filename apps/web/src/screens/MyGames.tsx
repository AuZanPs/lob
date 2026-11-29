import { SPORT_LABEL, WEEKDAY_SHORT, formatIdr, weekdayOf, type BookingDto } from '@lob/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Badge, ButtonLink } from '../components/Button';
import { EmptyState, ErrorState, PageSkeleton } from '../components/States';
import { api } from '../lib/api';
import { timeRange } from '../lib/format';
import { qk } from '../lib/query';
import { Title } from '../components/Title';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function bookingStatusBadge(b: Pick<BookingDto, 'status'>) {
  switch (b.status) {
    case 'confirmed':
      return <Badge tone="success">Confirmed</Badge>;
    case 'held':
      return <Badge tone="warn">Held</Badge>;
    case 'cancelled':
      return <Badge>Cancelled</Badge>;
    case 'expired':
      return <Badge>Expired</Badge>;
  }
}

function GameRow({ b }: { b: BookingDto }) {
  const mine = b.shares.find((s) => s.isMine);
  return (
    <li>
      <Link to={`/bookings/${b.id}`} className="game-row">
        <span className="game-row__date" aria-hidden="true">
          <small>{WEEKDAY_SHORT[weekdayOf(b.date)]}</small>
          <strong>{Number(b.date.slice(8, 10))}</strong>
          <small>{MONTHS[Number(b.date.slice(5, 7)) - 1]}</small>
        </span>
        <span className="grid min-w-0 gap-0.5">
          <span className="game-row__title">
            {SPORT_LABEL[b.sport]} at {b.clubName}
          </span>
          <span className="game-row__meta">
            {timeRange(b.startMin, b.durationMin)} · {b.courtName}
            {b.match ? ' · Open match' : ''}
            {b.isHost ? ' · Host' : ''}
          </span>
          <span className="sr-only">{b.date}</span>
        </span>
        <span className="game-row__right">
          {bookingStatusBadge(b)}
          {mine ? (
            <span className="text-xs text-muted tabular">
              {formatIdr(mine.amountIdr)} {mine.status === 'paid' ? 'paid' : 'to pay'}
            </span>
          ) : null}
        </span>
      </Link>
    </li>
  );
}

export function MyGames() {
  const bookings = useQuery({
    queryKey: qk.myBookings,
    queryFn: () => api<{ upcoming: BookingDto[]; past: BookingDto[] }>('/api/me/bookings'),
  });

  return (
    <div className="page page--narrow">
      <Title>My games · Lob</Title>
      <div className="page-head flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="page-title">My games</h1>
          <p className="page-sub">Courts you booked and seats you took.</p>
        </div>
        <ButtonLink to="/me/profile" variant="outline" shape="pill" size="sm">
          Profile and level
        </ButtonLink>
      </div>
      {bookings.isPending ? (
        <PageSkeleton rows={3} />
      ) : bookings.isError ? (
        <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} />
      ) : (
        <div className="grid gap-10">
          <section aria-labelledby="upcoming-title" className="grid gap-3">
            <h2 id="upcoming-title" className="section-title">
              Upcoming
            </h2>
            {bookings.data.upcoming.length ? (
              <ul className="game-list">
                {bookings.data.upcoming.map((b) => (
                  <GameRow key={b.id} b={b} />
                ))}
              </ul>
            ) : (
              <EmptyState
                action={
                  <ButtonLink to="/me/profile" variant="primary" shape="pill">
                    Set your level
                  </ButtonLink>
                }
              >
                No games coming up. Book from your club’s Lob page; set your level so open matches fit you.
              </EmptyState>
            )}
          </section>
          {bookings.data.past.length ? (
            <section aria-labelledby="past-title" className="grid gap-3">
              <h2 id="past-title" className="section-title">
                Past
              </h2>
              <ul className="game-list">
                {bookings.data.past.map((b) => (
                  <GameRow key={b.id} b={b} />
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
