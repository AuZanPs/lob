import { QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { ModeProvider } from './components/Brand';
import { AppLayout, MarketingLayout, RequireAuth, RootLayout } from './components/Layouts';
import { RouteError } from './components/RouteError';
import { ToastProvider } from './components/Toast';
import { queryClient } from './lib/query';
import { AuthScreen } from './screens/Auth';
import { BookingDetail } from './screens/BookingDetail';
import { ClubPage } from './screens/club/ClubPage';
import { Invite } from './screens/Invite';
import { Landing } from './screens/Landing';
import { MyGames } from './screens/MyGames';
import { PrivacyPage, RefundsPage, TermsPage } from './screens/Legal';
import { NotFound } from './screens/NotFound';
import { ForgotPassword, ResetPassword } from './screens/PasswordReset';
import { PricingPage } from './screens/Pricing';
import { PayReturn, PayTest } from './screens/Pay';
import { Profile } from './screens/Profile';
import { Start } from './screens/Start';
import { PageSkeleton } from './components/States';

// The club admin is its own chunk: players never download it.
const AdminLayout = lazy(() => import('./screens/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const Today = lazy(() => import('./screens/admin/Today').then((m) => ({ default: m.Today })));
const Courts = lazy(() => import('./screens/admin/Courts').then((m) => ({ default: m.Courts })));
const Pricing = lazy(() => import('./screens/admin/Pricing').then((m) => ({ default: m.Pricing })));
const Members = lazy(() => import('./screens/admin/Members').then((m) => ({ default: m.Members })));
const Settings = lazy(() => import('./screens/admin/Settings').then((m) => ({ default: m.Settings })));
const Billing = lazy(() => import('./screens/admin/Billing').then((m) => ({ default: m.Billing })));
const Refunds = lazy(() => import('./screens/admin/Refunds').then((m) => ({ default: m.Refunds })));

function AdminFallback() {
  return (
    <div className="page">
      <PageSkeleton rows={4} label="Loading the club admin" />
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <RootLayout />,
    errorElement: <RouteError />,
    children: [
      {
        element: <MarketingLayout />,
        children: [
          { index: true, element: <Landing /> },
          { path: 'sign-in', element: <AuthScreen mode="sign-in" /> },
          { path: 'sign-up', element: <AuthScreen mode="sign-up" /> },
          { path: 'forgot-password', element: <ForgotPassword /> },
          { path: 'reset-password', element: <ResetPassword /> },
          { path: 'pricing', element: <PricingPage /> },
          { path: 'terms', element: <TermsPage /> },
          { path: 'privacy', element: <PrivacyPage /> },
          { path: 'refunds', element: <RefundsPage /> },
          {
            path: 'start',
            element: (
              <RequireAuth>
                <Start />
              </RequireAuth>
            ),
          },
        ],
      },
      {
        element: <AppLayout />,
        children: [
          { path: 'c/:slug', element: <ClubPage /> },
          {
            path: 'bookings/:id',
            element: (
              <RequireAuth>
                <BookingDetail />
              </RequireAuth>
            ),
          },
          { path: 'j/:bookingId/:code', element: <Invite /> },
          {
            path: 'me',
            element: (
              <RequireAuth>
                <MyGames />
              </RequireAuth>
            ),
          },
          {
            path: 'me/profile',
            element: (
              <RequireAuth>
                <Profile />
              </RequireAuth>
            ),
          },
          { path: 'pay/test/:orderId', element: <PayTest /> },
          { path: 'pay/return', element: <PayReturn /> },
          { path: '*', element: <NotFound /> },
        ],
      },
      {
        path: 'admin/:clubId',
        element: (
          <RequireAuth>
            <Suspense fallback={<AdminFallback />}>
              <AdminLayout />
            </Suspense>
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Today /> },
          { path: 'courts', element: <Courts /> },
          { path: 'pricing', element: <Pricing /> },
          { path: 'members', element: <Members /> },
          { path: 'settings', element: <Settings /> },
          { path: 'refunds', element: <Refunds /> },
          { path: 'billing', element: <Billing /> },
        ],
      },
    ],
  },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ModeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </ModeProvider>
    </QueryClientProvider>
  );
}
