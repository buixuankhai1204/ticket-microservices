import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { fetchAllPages } from '@/shared/api/fetchAllPages';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const MAX_SEAT_MAP_SIZE = 2_000;

const seatSchema = z.object({
  id: z.string(),
  section: z.string(),
  row: z.string(),
  number: z.string(),
  status: z.enum(['available', 'reserved', 'booked']),
  price_minor: z.number().int(),
});

export type Seat = z.infer<typeof seatSchema>;

export const seatMapKey = (eventId: string) => ['seats', eventId] as const;

function fetchSeatMap(eventId: string, signal: AbortSignal): Promise<Seat[]> {
  return fetchAllPages(
    (offset) =>
      request(`/events/${encodeURIComponent(eventId)}/seats`, {
        query: { limit: 100, offset },
        schema: pageOf(seatSchema),
        signal,
      }),
    { keyOf: (seat) => seat.id, maxItems: MAX_SEAT_MAP_SIZE },
  );
}

export function useSeatMap(eventId: string) {
  return useQuery({
    queryKey: seatMapKey(eventId),
    queryFn: ({ signal }) => fetchSeatMap(eventId, signal),
    staleTime: 10_000,
    refetchOnWindowFocus: 'always',
  });
}
