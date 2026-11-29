import type { ReactNode } from 'react';
import { Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { signInHref, useSession } from '../lib/auth';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import { PageSkeleton } from './States';

export function RootLayout() {
  return (
    <>
      <ScrollRestoration />
      <Outlet />
    </>
  );
}

export function MarketingLayout() {
  return (
    <div className="site">
      <SiteHeader variant="marketing" />
      <main id="main" className="site__main">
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
      <main id="main" className="site__main">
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
