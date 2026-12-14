import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { adminBookingSchema, type BookingStatus } from '../model/booking';
import { bookingSummarySchema } from '../model/summary';

export const ADMIN_BOOKINGS_PAGE_SIZE = 20;
export const adminBookingsKey = ['admin', 'bookings'] as const;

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

export function useBookingSummary(eventId: string) {
  return useQuery({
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
