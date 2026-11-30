import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';
import { bookingKeys, bookingSchema } from './bookings';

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
  });
}
