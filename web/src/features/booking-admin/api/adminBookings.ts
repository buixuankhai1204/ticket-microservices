import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { hasStatus } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { adminBookingSchema, type BookingStatus } from '../model/booking';
import { bookingSummarySchema } from '../model/summary';

export const ADMIN_BOOKINGS_PAGE_SIZE = 20;
export const adminBookingsKey = ['admin', 'bookings'] as const;
const DRAIN_POLL_MS = 5_000;

export interface AdminBookingsFilter {
  eventId?: string;
  userId?: string;
  status?: BookingStatus;
  checkedIn?: boolean;
  offset: number;
}

export function useAdminBookings(filter: AdminBookingsFilter) {
  return useQuery({
    queryKey: [...adminBookingsKey, 'list', filter],
    queryFn: ({ signal }) =>
      request('/admin/bookings', {
        query: {
          event_id: filter.eventId,
          user_id: filter.userId,
          status: filter.status,
          checked_in: filter.checkedIn,
          limit: ADMIN_BOOKINGS_PAGE_SIZE,
          offset: filter.offset,
        },
        schema: pageOf(adminBookingSchema),
        cache: 'no-store',
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useAdminBooking(bookingId: string) {
  return useQuery({
    queryKey: [...adminBookingsKey, 'detail', bookingId],
    queryFn: ({ signal }) =>
      request(`/admin/bookings/${encodeURIComponent(bookingId)}`, {
        schema: adminBookingSchema,
        cache: 'no-store',
        signal,
      }),
    staleTime: 0,
  });
}

function summaryQuery(eventId: string) {
  return queryOptions({
    queryKey: [...adminBookingsKey, 'summary', eventId],
    queryFn: ({ signal }) =>
      request('/admin/bookings/summary', {
        query: { event_id: eventId },
        schema: bookingSummarySchema,
        cache: 'no-store',
        signal,
      }),
    staleTime: 0,
  });
}

export function useCheckInTotals(eventIds: string[]) {
  return useQueries({
    queries: eventIds.map(summaryQuery),
    combine: (results) => ({
      pending: results.some((result) => result.isPending),
      forbidden: results.some((result) => hasStatus(result.error, 403)),
      failed: results.find((result) => result.error)?.error ?? null,
      checkedIn: results.reduce(
        (sum, { data }) => sum + (data?.checked_in_seats ?? 0),
        0,
      ),
      refetch: () =>
        results.forEach((result) => {
          if (result.error) {
            void result.refetch();
          }
        }),
    }),
  });
}

export function useBookingSummary(
  eventId: string | undefined,
  { draining = false } = {},
) {
  return useQuery({
    queryKey: [...adminBookingsKey, 'summary', eventId],
    queryFn: eventId
      ? ({ signal }) =>
          request('/admin/bookings/summary', {
            query: { event_id: eventId },
            schema: bookingSummarySchema,
            cache: 'no-store',
            signal,
          })
      : skipToken,
    staleTime: 0,
    refetchInterval:
      draining &&
      ((query) =>
        query.state.data?.open_bookings === 0 ||
        hasStatus(query.state.error, 403)
          ? false
          : DRAIN_POLL_MS),
  });
}
