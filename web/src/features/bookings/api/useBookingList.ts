import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { bookingKeys, bookingSchema } from './bookings';

export const PENDING_REFRESH_MS = 5_000;

export function useBookingList(offset: number) {
  return useQuery({
    queryKey: [...bookingKeys.lists, offset],
    queryFn: ({ signal }) =>
      request('/bookings', {
        query: { limit: 20, offset },
        schema: pageOf(bookingSchema),
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.data.some(
        ({ status }) => status === 'pending' || status === 'held',
      )
        ? PENDING_REFRESH_MS
        : false,
  });
}
