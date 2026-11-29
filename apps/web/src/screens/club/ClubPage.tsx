import { whatsappLink, type PublicClub } from '@lob/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams, useParams } from 'react-router';
import { Badge, ButtonAnchor, ButtonLink } from '../../components/Button';
import { InfoIcon, LocationIcon, WhatsappIcon } from '../../components/icons';
import { ErrorState, PageSkeleton } from '../../components/States';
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

export function ClubPage() {
  const { slug = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const club = useClub(slug);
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

  if (club.isPending) {
    return (
      <div className="page">
        <PageSkeleton rows={5} />
      </div>
    );
  }
  if (club.isError) {
    if (isApiError(club.error) && club.error.status === 404) {
      return (
        <div className="page page--narrow">
          <Title>Club not found · Lob</Title>
          <div className="state">
            <h1 className="page-title">We could not find this club.</h1>
            <p className="state__text">Check the link with the club. Club pages live at /c/ and the club’s name.</p>
            <ButtonLink to="/" variant="primary" shape="pill">
              Go to Lob
            </ButtonLink>
          </div>
        </div>
      );
    }
    return (
      <div className="page">
        <ErrorState error={club.error} onRetry={() => void club.refetch()} />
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
          <p className="club-head__meta">
            <LocationIcon size={16} />
            <span>{[c.address, c.city].filter(Boolean).join(', ')}</span>
          </p>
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
            shape="pill"
          >
            <WhatsappIcon />
            WhatsApp the club
          </ButtonAnchor>
        ) : null}
      </header>

      {!c.acceptingBookings ? (
        <div className="banner mb-6" role="status">
          <InfoIcon />
          <span>This club is not taking online bookings right now. Message the club to book a court.</span>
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
            onClick={() => setTab(t.id)}
          >
            {t.label}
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
