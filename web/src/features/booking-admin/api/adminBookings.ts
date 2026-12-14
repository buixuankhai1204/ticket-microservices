import { useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { bookingSummarySchema } from '../model/summary';

export const adminBookingsKey = ['admin', 'bookings'] as const;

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
