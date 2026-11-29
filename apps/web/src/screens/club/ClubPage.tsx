import { minutesLabel, whatsappLink, type OpenMatchDto, type PublicClub } from '@lob/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useParams } from 'react-router';
import { Badge, ButtonAnchor, ButtonLink } from '../../components/Button';
import { ClockIcon, InfoIcon, LocationIcon, WhatsappIcon } from '../../components/icons';
import { ErrorState, Skeleton } from '../../components/States';
import { api, isApiError } from '../../lib/api';
import { stampDate } from '../../lib/format';
import { qk } from '../../lib/query';
import { BookTab } from './BookTab';
import { MatchesTab } from './MatchesTab';
import { MembershipsTab } from './MembershipsTab';
import { Title } from '../../components/Title';

export type ClubTab = 'book' | 'matches' | 'memberships';
const TABS: { id: ClubTab; label: string }[] = [
  { id: 'book', label: 'Book a court' },
  { id: 'matches', label: 'Open matches' },
  { id: 'memberships', label: 'Memberships' },
];

export function useClub(slug: string) {
  return useQuery({
    queryKey: qk.club(slug),
    queryFn: () => api<PublicClub>(`/api/clubs/${encodeURIComponent(slug)}`),
  });
}

function ClubSkeleton() {
  return (
    <div className="page club" role="status" aria-label="Loading the club">
      <div className="club-head">
        <div className="club-head__text w-full">
          <Skeleton className="h-10 w-72 max-w-[80%]" />
          <Skeleton className="h-4 w-64 max-w-[70%]" />
          <Skeleton className="h-4 w-96 max-w-[90%]" />
        </div>
      </div>
      <Skeleton className="mb-6 h-12 w-full" />
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-[72px] w-[60px] flex-none" />
        ))}
      </div>
      <Skeleton className="mt-6 h-[420px] w-full" />
    </div>
  );
}

export function ClubPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const club = useClub(slug);
  const matches = useQuery({
    queryKey: qk.matches(slug),
    queryFn: () => api<OpenMatchDto[]>(`/api/clubs/${encodeURIComponent(slug)}/matches`),
    enabled: club.isSuccess,
    refetchInterval: 60_000,
  });
  const openCount = matches.data?.filter((m) => m.seatsOpen > 0).length ?? 0;
  const tabParam = params.get('tab');
  const tab: ClubTab = tabParam === 'matches' || tabParam === 'memberships' ? tabParam : 'book';

  const setTab = (next: ClubTab) => {
    setParams(
      (p) => {
        const n = new URLSearchParams(p);
        if (next === 'book') n.delete('tab');
        else n.set('tab', next);
        return n;
      },
      { replace: true },
    );
  };

  if (club.isPending) return <ClubSkeleton />;
  if (club.isError) {
    if (isApiError(club.error) && club.error.status === 404) {
      return (
        <div className="page page--narrow">
          <Title>Club not found · Lob</Title>
          <div className="state">
            <h1 className="page-title">We could not find this club.</h1>
            <p className="state__text">Check the link with the club. Club pages live at /c/ and the club’s name.</p>
            <ButtonLink to="/" variant="primary">
              Go to Lob
            </ButtonLink>
          </div>
        </div>
      );
    }
    return (
      <div className="page">
        <ErrorState error={club.error} onRetry={() => void club.refetch()} retrying={club.isFetching} />
      </div>
    );
  }

  const c = club.data;
  const waText = `Hi ${c.name}, I have a question about booking a court.`;

  return (
    <div className="page club">
      <Title>{`${c.name} · Book a court`}</Title>
      <header className="club-head">
        <div className="club-head__text">
          <h1 className="club-head__name">{c.name}</h1>
          <ul className="club-head__facts">
            <li>
              <LocationIcon size={16} />
              <span>{[c.address, c.city].filter(Boolean).join(', ')}</span>
            </li>
            <li>
              <ClockIcon size={16} />
              <span className="tabular">
                Open {minutesLabel(c.openMin)}–{minutesLabel(c.closeMin)}
              </span>
            </li>
          </ul>
          {c.about ? <p className="club-head__about">{c.about}</p> : null}
          {c.myMembership ? (
            <p>
              <Badge tone="ink">
                {c.myMembership.name} member · {c.myMembership.discountPct}% off until{' '}
                {stampDate(c.myMembership.endsAt, c.utcOffsetMin)}
              </Badge>
            </p>
          ) : null}
        </div>
        {c.whatsapp ? (
          <ButtonAnchor
            href={whatsappLink(waText, c.whatsapp)}
            target="_blank"
            rel="noopener noreferrer"
            variant="outline"
          >
            <WhatsappIcon />
            WhatsApp the club
          </ButtonAnchor>
        ) : null}
      </header>

      {!c.acceptingBookings ? (
        <div className="banner banner--warn mb-6" role="status">
          <InfoIcon />
          <span className="banner__body">
            This club is not taking online bookings right now. Message the club to book a court.
          </span>
        </div>
      ) : null}

      <div className="tabs mb-6" role="tablist" aria-label="Club page">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className="tabs__item"
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
              e.preventDefault();
              const i = TABS.findIndex((x) => x.id === tab);
              const nextTab = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
              if (nextTab) {
                setTab(nextTab.id);
                document.getElementById(`tab-${nextTab.id}`)?.focus();
              }
            }}
          >
            {t.label}
            {t.id === 'matches' && openCount > 0 ? (
              <span className="tabs__count" aria-label={`${openCount} open`}>
                {openCount}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'book' ? <BookTab club={c} /> : null}
        {tab === 'matches' ? <MatchesTab club={c} onBook={() => setTab('book')} /> : null}
        {tab === 'memberships' ? <MembershipsTab club={c} /> : null}
      </div>
    </div>
  );
}
