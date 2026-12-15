import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { fetchAllPages, TooManyItemsError } from '@/shared/api/fetchAllPages';
import { request, type QueryParams } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const MAX_SEATS_SHOWN = 2_000;

const seatSchema = z.object({
  id: z.string(),
  section: z.string(),
  row: z.string(),
  number: z.string(),
  status: z.enum(['available', 'reserved', 'booked']),
  price_minor: z.number().int(),
});

export type Seat = z.infer<typeof seatSchema>;

const sectionSchema = z.object({
  name: z.string(),
  total_seats: z.number().int(),
  available_seats: z.number().int(),
  min_price_minor: z.number().int(),
});

export type Section = z.infer<typeof sectionSchema>;

export type SeatSet =
  { seats: Seat[]; total: number } | { seats: null; total: number };

export const seatMapKey = (eventId: string) => ['seats', eventId] as const;

const eventPath = (eventId: string) => `/events/${encodeURIComponent(eventId)}`;

function fetchSeats(
  eventId: string,
  filter: QueryParams,
  signal: AbortSignal,
): Promise<Seat[]> {
  return fetchAllPages(
    (offset) =>
      request(`${eventPath(eventId)}/seats`, {
        query: { ...filter, limit: 100, offset },
        schema: pageOf(seatSchema),
        signal,
      }),
    { keyOf: (seat) => seat.id, maxItems: MAX_SEATS_SHOWN },
  );
}

async function fetchSeatSet(
  eventId: string,
  filter: QueryParams,
  signal: AbortSignal,
): Promise<SeatSet> {
  try {
    const seats = await fetchSeats(eventId, filter, signal);
    return { seats, total: seats.length };
  } catch (error) {
    if (error instanceof TooManyItemsError) {
      return { seats: null, total: error.total };
    }
    throw error;
  }
}

const liveSeats = {
  staleTime: 10_000,
  refetchOnWindowFocus: 'always',
} as const;

export type RefreshEvery = number | false;

export function useSeatMap(
  eventId: string,
  refreshEvery: RefreshEvery = false,
) {
  return useQuery({
    ...liveSeats,
    refetchInterval: refreshEvery,
    queryKey: [...seatMapKey(eventId), 'whole'],
    queryFn: ({ signal }) => fetchSeatSet(eventId, {}, signal),
  });
}

export function useSectionSeats(
  eventId: string,
  section: string | undefined,
  refreshEvery: RefreshEvery = false,
) {
  return useQuery({
    ...liveSeats,
    refetchInterval: refreshEvery,
    queryKey: [...seatMapKey(eventId), 'section', section],
    queryFn: ({ signal }) => fetchSeatSet(eventId, { section }, signal),
    enabled: section !== undefined,
  });
}

export function useSeatsByIds(
  eventId: string,
  seatIds: string[],
  refreshEvery: RefreshEvery = false,
) {
  const ids = [...seatIds].sort().join(',');
  return useQuery({
    ...liveSeats,
    refetchInterval: refreshEvery,
    queryKey: [...seatMapKey(eventId), 'ids', ids],
    queryFn: ({ signal }) => fetchSeats(eventId, { ids }, signal),
    enabled: ids !== '',
    placeholderData: keepPreviousData,
  });
}

export function useSections(eventId: string, enabled: boolean) {
  return useQuery({
    ...liveSeats,
    queryKey: [...seatMapKey(eventId), 'sections'],
    queryFn: ({ signal }) =>
      fetchAllPages(
        (offset) =>
          request(`${eventPath(eventId)}/sections`, {
            query: { limit: 100, offset },
            schema: pageOf(sectionSchema),
            signal,
          }),
        { keyOf: (section) => section.name },
      ),
    enabled,
  });
}
