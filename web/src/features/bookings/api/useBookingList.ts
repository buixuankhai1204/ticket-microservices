import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { bookingKeys, listBookings } from './bookings';

export const PENDING_REFRESH_MS = 5_000;

export function useBookingList(offset: number) {
  return useQuery({
    queryKey: [...bookingKeys.lists, offset],
    queryFn: ({ signal }) => listBookings(offset, signal),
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
