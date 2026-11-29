import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

/** Query keys, one branch per resource, so a mutation can invalidate a branch. */
export const qk = {
  me: ['me'] as const,
  myBookings: ['me', 'bookings'] as const,
  myClubs: ['me', 'clubs'] as const,
  club: (slug: string) => ['club', slug] as const,
  availability: (slug: string, date: string) => ['club', slug, 'availability', date] as const,
  matches: (slug: string) => ['club', slug, 'matches'] as const,
  booking: (id: string) => ['booking', id] as const,
  invite: (bookingId: string, code: string) => ['invite', bookingId, code] as const,
  mockPayment: (orderId: string) => ['payment', 'test', orderId] as const,
  paymentStatus: (orderId: string) => ['payment', 'status', orderId] as const,
  admin: {
    all: (clubId: string) => ['admin', clubId] as const,
    overview: (clubId: string, date: string) => ['admin', clubId, 'overview', date] as const,
    courts: (clubId: string) => ['admin', clubId, 'courts'] as const,
    priceRules: (clubId: string) => ['admin', clubId, 'price-rules'] as const,
    plans: (clubId: string) => ['admin', clubId, 'membership-plans'] as const,
    members: (clubId: string) => ['admin', clubId, 'members'] as const,
    billing: (clubId: string) => ['admin', clubId, 'billing'] as const,
    booking: (clubId: string, id: string) => ['admin', clubId, 'booking', id] as const,
  },
};
