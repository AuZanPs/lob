import { useEffect, useRef, type ReactNode } from 'react';
import { Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { signInHref, useSession } from '../lib/auth';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { PageSkeleton } from './States';

/**
 * After a route change, put keyboard and screen reader focus on the new
 * page's heading (or on <main> while it is still loading), the way a full
 * page load would. Query-string changes, such as picking a slot, stay put.
 */
function RouteFocus() {
  const { pathname } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const id = window.requestAnimationFrame(() => {
      const main = document.getElementById('main');
      if (!main) return;
      if (main.contains(document.activeElement) && document.activeElement !== main) return;
      const target = main.querySelector<HTMLElement>('h1') ?? main;
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.setAttribute('data-route-focus', '');
      target.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(id);
  }, [pathname]);
  return null;
}

export function RootLayout() {
  return (
    <>
      <ScrollRestoration />
      <RouteFocus />
      <Outlet />
    </>
  );
}

export function MarketingLayout() {
  return (
    <div className="site">
      <SiteHeader variant="marketing" />
      <main id="main" className="site__main" tabIndex={-1} data-route-focus="">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}

export function AppLayout() {
  return (
    <div className="site">
      <SiteHeader variant="app" />
      <main id="main" className="site__main" tabIndex={-1} data-route-focus="">
        <Outlet />
      </main>
      <SiteFooter slim />
    </div>
  );
}

/** Sends a signed-out visitor to sign in, then back here. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { data, isPending } = useSession();
  const location = useLocation();
  if (isPending) {
    return (
      <div className="page page--narrow">
        <PageSkeleton rows={3} />
      </div>
    );
  }
  if (!data?.user) {
    return <Navigate to={signInHref(`${location.pathname}${location.search}`)} replace />;
  }
  return <>{children}</>;
}
