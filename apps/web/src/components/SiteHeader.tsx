import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import type { MyClub } from '@lob/shared';
import { api } from '../lib/api';
import { signOut, useSession } from '../lib/auth';
import { initials } from '../lib/format';
import { qk } from '../lib/query';
import { HomeLink, ThemeToggle } from './Brand';
import { Button, ButtonLink } from './Button';
import { Dialog } from './Dialog';
import { BuildingIcon, CalendarIcon, LogoutIcon, MenuIcon, UserIcon } from './icons';
import { Menu } from './Menu';

export function useMyClubs(enabled: boolean) {
  return useQuery({
    queryKey: qk.myClubs,
    queryFn: () => api<MyClub[]>('/api/me/clubs'),
    enabled,
    staleTime: 60_000,
  });
}

export function useSignOut() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return async () => {
    await signOut();
    qc.clear();
    navigate('/');
  };
}

/**
 * One header for every public and player page. `marketing` adds the homepage
 * links and the trial pill; `app` keeps to what a player needs.
 */
export function SiteHeader({ variant = 'marketing' }: { variant?: 'marketing' | 'app' }) {
  const { data: session, isPending } = useSession();
  const user = session?.user;
  const clubs = useMyClubs(Boolean(user));
  const location = useLocation();
  const doSignOut = useSignOut();
  const [drawer, setDrawer] = useState(false);
  const next = `${location.pathname}${location.search}`;
  const signInTo = `/sign-in?next=${encodeURIComponent(next === '/' ? '/me' : next)}`;
  const myClubs = clubs.data ?? [];
  const firstClub = myClubs[0];
  const clubHref = firstClub ? `/admin/${firstClub.id}` : '/start';
  const clubLabel = myClubs.length === 1 && firstClub ? firstClub.name : myClubs.length > 1 ? 'My clubs' : 'Run a club';

  const marketingLinks =
    variant === 'marketing'
      ? [
          { to: '/pricing', label: 'Pricing' },
          { to: '/#players', label: 'For players' },
          { to: '/#faq', label: 'Questions' },
        ]
      : [];

  return (
    <header className="site-header">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="site-header__inner">
        <HomeLink size={23} />
        <nav className="site-header__links" aria-label="Main">
          {marketingLinks.map((l) => (
            <NavLink key={l.to} to={l.to} end className="site-header__link">
              {l.label}
            </NavLink>
          ))}
          {user ? (
            <>
              <NavLink to="/me" end className="site-header__link">
                My games
              </NavLink>
              {myClubs.length > 1 ? (
                <Menu
                  label="My clubs"
                  trigger={<span>My clubs</span>}
                  triggerClassName="site-header__link"
                  align="left"
                >
                  {(close) =>
                    myClubs.map((c) => (
                      <Link key={c.id} to={`/admin/${c.id}`} className="menu__item" onClick={close}>
                        <BuildingIcon />
                        {c.name}
                      </Link>
                    ))
                  }
                </Menu>
              ) : (
                <Link to={clubHref} className="site-header__link">
                  {clubLabel}
                </Link>
              )}
            </>
          ) : null}
        </nav>
        <div className="site-header__actions">
          <ThemeToggle />
          {isPending ? (
            <span className="site-header__placeholder" aria-hidden="true" />
          ) : user ? (
            <div className="site-header__desktop">
              <Menu
                label="Account"
                trigger={<span className="avatar avatar--sm">{initials(user.name)}</span>}
                triggerClassName="site-header__account"
              >
                {(close) => (
                  <>
                    <p className="menu__label">
                      {user.name || user.email}
                      {user.name ? <small>{user.email}</small> : null}
                    </p>
                    <Link to="/me" className="menu__item" onClick={close}>
                      <CalendarIcon />
                      My games
                    </Link>
                    <Link to="/me/profile" className="menu__item" onClick={close}>
                      <UserIcon />
                      Profile and level
                    </Link>
                    <div className="menu__sep" />
                    <button
                      type="button"
                      className="menu__item"
                      onClick={() => {
                        close();
                        void doSignOut();
                      }}
                    >
                      <LogoutIcon />
                      Sign out
                    </button>
                  </>
                )}
              </Menu>
            </div>
          ) : (
            <div className="site-header__desktop">
              <Link to={signInTo} className="site-header__link">
                Sign in
              </Link>
              {variant === 'marketing' ? (
                <ButtonLink to="/start" variant="primary" shape="pill" size="md">
                  Start free trial
                </ButtonLink>
              ) : null}
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            shape="pill"
            className="site-header__burger"
            aria-label="Open menu"
            onClick={() => setDrawer(true)}
          >
            <MenuIcon />
          </Button>
        </div>
      </div>

      <Dialog open={drawer} onClose={() => setDrawer(false)} title="Menu" side="right">
        <nav className="drawer-nav" aria-label="Menu">
          <Link to="/" className="drawer-nav__link" onClick={() => setDrawer(false)}>
            Home
          </Link>
          {marketingLinks.map((l) => (
            <Link key={l.to} to={l.to} className="drawer-nav__link" onClick={() => setDrawer(false)}>
              {l.label}
            </Link>
          ))}
          {user ? (
            <>
              <Link to="/me" className="drawer-nav__link" onClick={() => setDrawer(false)}>
                My games
              </Link>
              <Link to="/me/profile" className="drawer-nav__link" onClick={() => setDrawer(false)}>
                Profile and level
              </Link>
              {myClubs.length ? (
                myClubs.map((c) => (
                  <Link
                    key={c.id}
                    to={`/admin/${c.id}`}
                    className="drawer-nav__link"
                    onClick={() => setDrawer(false)}
                  >
                    {c.name}
                  </Link>
                ))
              ) : (
                <Link to="/start" className="drawer-nav__link" onClick={() => setDrawer(false)}>
                  Run a club
                </Link>
              )}
              <button
                type="button"
                className="drawer-nav__link"
                onClick={() => {
                  setDrawer(false);
                  void doSignOut();
                }}
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link to={signInTo} className="drawer-nav__link" onClick={() => setDrawer(false)}>
                Sign in
              </Link>
              <ButtonLink
                to="/start"
                variant="primary"
                shape="pill"
                size="lg"
                block
                className="mt-4"
                onClick={() => setDrawer(false)}
              >
                Start free trial
              </ButtonLink>
            </>
          )}
        </nav>
      </Dialog>
    </header>
  );
}
