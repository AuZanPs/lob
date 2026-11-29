import {
  DEFAULT_UTC_OFFSET_MIN,
  PLANS,
  dateKeyAt,
  type ClubOverview,
} from '@lob/shared';
import { useQuery } from '@tanstack/react-query';
import { Suspense, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useOutletContext, useParams } from 'react-router';
import { HomeLink, ThemeToggle } from '../../components/Brand';
import { Button, ButtonLink } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import {
  AlertIcon,
  ArrowUpRightIcon,
  CalendarIcon,
  CardIcon,
  DashboardIcon,
  InfoIcon,
  MenuIcon,
  SettingsIcon,
  TagIcon,
  UsersIcon,
} from '../../components/icons';
import { ErrorState, PageSkeleton } from '../../components/States';
import { api, isApiError } from '../../lib/api';
import { qk } from '../../lib/query';

export type AdminClub = ClubOverview['club'];
export type AdminCtx = { clubId: string; club: AdminClub; base: ClubOverview };

export function useAdmin(): AdminCtx {
  return useOutletContext<AdminCtx>();
}

export function adminPath(clubId: string, path = ''): string {
  return `/api/admin/clubs/${encodeURIComponent(clubId)}${path}`;
}

export function fetchOverview(clubId: string, date: string) {
  return api<ClubOverview>(adminPath(clubId, `/overview?date=${date}`));
}

const NAV = [
  { to: '', label: 'Today', Icon: DashboardIcon, end: true },
  { to: 'courts', label: 'Courts', Icon: CalendarIcon },
  { to: 'pricing', label: 'Pricing', Icon: TagIcon },
  { to: 'members', label: 'Members', Icon: UsersIcon },
  { to: 'settings', label: 'Settings', Icon: SettingsIcon },
  { to: 'billing', label: 'Billing', Icon: CardIcon },
] as const;

function AdminNav({ clubId, slug, onNavigate }: { clubId: string; slug: string; onNavigate?: () => void }) {
  return (
    <nav className="admin-nav" aria-label="Club admin">
      {NAV.map(({ to, label, Icon, ...rest }) => (
        <NavLink
          key={label}
          to={to ? `/admin/${clubId}/${to}` : `/admin/${clubId}`}
          end={'end' in rest}
          className="admin-nav__link"
          onClick={onNavigate}
        >
          <Icon />
          {label}
        </NavLink>
      ))}
      <div className="admin-nav__sep" />
      <a
        href={`/c/${slug}`}
        target="_blank"
        rel="noopener noreferrer"
        className="admin-nav__link"
        onClick={onNavigate}
      >
        <ArrowUpRightIcon />
        View booking page
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </nav>
  );
}

const DAY = 86_400_000;

function PlanBanner({ club, clubId }: { club: AdminClub; clubId: string }) {
  const { plan } = club;
  const daysLeft = Math.max(0, Math.ceil((plan.activeUntil - Date.now()) / DAY));
  const billing = `/admin/${clubId}/billing`;
  if (!plan.active) {
    return (
      <div className="banner banner--warn" role="status">
        <AlertIcon />
        <span>
          {plan.plan === 'trial' ? 'Your trial has ended' : 'Your plan has ended'}, so your booking page is
          not taking bookings. <Link to={billing}>Choose a plan</Link> to open it again.
        </span>
      </div>
    );
  }
  if (plan.plan === 'trial') {
    return (
      <div className="banner" role="status">
        <InfoIcon />
        <span>
          Trial: {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left. <Link to={billing}>Pick a plan</Link> to
          keep bookings open after it ends.
        </span>
      </div>
    );
  }
  if (daysLeft <= 7) {
    return (
      <div className="banner" role="status">
        <InfoIcon />
        <span>
          Your {PLANS[plan.plan].name} plan ends in {daysLeft} {daysLeft === 1 ? 'day' : 'days'}.{' '}
          <Link to={billing}>Renew in Billing</Link>.
        </span>
      </div>
    );
  }
  return null;
}

export function AdminLayout() {
  const { clubId = '' } = useParams();
  const location = useLocation();
  const [menu, setMenu] = useState(false);
  const initialDate = dateKeyAt(Date.now(), DEFAULT_UTC_OFFSET_MIN);
  const overview = useQuery({
    queryKey: qk.admin.overview(clubId, initialDate),
    queryFn: () => fetchOverview(clubId, initialDate),
  });

  if (overview.isPending) {
    return (
      <div className="page">
        <PageSkeleton rows={5} />
      </div>
    );
  }
  if (overview.isError) {
    const forbidden = isApiError(overview.error) && (overview.error.status === 403 || overview.error.status === 404);
    return (
      <div className="page page--narrow">
        <HomeLink />
        {forbidden ? (
          <div className="state">
            <h1 className="page-title">You do not run this club</h1>
            <p className="state__text">Only the club’s owner and staff can open its admin. Check the link, or set up your own club.</p>
            <ButtonLink to="/start" variant="primary" shape="pill">
              Set up a club
            </ButtonLink>
          </div>
        ) : (
          <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />
        )}
      </div>
    );
  }

  const base = overview.data;
  const club = base.club;
  const ctx: AdminCtx = { clubId, club, base };

  return (
    <div className="admin">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <aside className="admin-side">
        <div className="admin-side__brand">
          <HomeLink size={22} />
        </div>
        <div className="admin-side__club">
          <p className="admin-side__name">{club.name}</p>
          <p className="admin-side__city">{club.city}</p>
        </div>
        <AdminNav clubId={clubId} slug={club.slug} />
        <div className="admin-side__foot">
          <Link to="/me" className="admin-nav__link">
            My games
          </Link>
          <ThemeToggle />
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-top">
          <div className="min-w-0">
            <HomeLink size={20} />
          </div>
          <p className="admin-top__club">{club.name}</p>
          <ThemeToggle />
          <Button variant="ghost" size="icon" shape="pill" aria-label="Open club menu" onClick={() => setMenu(true)}>
            <MenuIcon />
          </Button>
        </header>

        <main id="main" className="admin-content" key={location.pathname}>
          <div className="grid gap-3 empty:hidden">
            <PlanBanner club={club} clubId={clubId} />
            {club.paymentsMode === 'test' ? (
              <div className="banner" role="status">
                <InfoIcon />
                <span>
                  Payments are in test mode. Add your Midtrans keys in{' '}
                  <Link to={`/admin/${clubId}/settings`}>Settings</Link> to take real payments.
                </span>
              </div>
            ) : null}
          </div>
          <Suspense fallback={<PageSkeleton rows={4} />}>
            <Outlet context={ctx} />
          </Suspense>
        </main>
      </div>

      <Dialog open={menu} onClose={() => setMenu(false)} title={club.name} side="left">
        <AdminNav clubId={clubId} slug={club.slug} onNavigate={() => setMenu(false)} />
        <div className="admin-nav mt-2">
          <Link to="/me" className="admin-nav__link" onClick={() => setMenu(false)}>
            My games
          </Link>
        </div>
      </Dialog>
    </div>
  );
}
