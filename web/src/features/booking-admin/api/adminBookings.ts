import { skipToken, useQuery } from '@tanstack/react-query';
import { hasStatus } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { bookingSummarySchema } from '../model/summary';

export const adminBookingsKey = ['admin', 'bookings'] as const;
const DRAIN_POLL_MS = 5_000;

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
