import {
  keepPreviousData,
  queryOptions,
  useQueries,
  useQuery,
} from '@tanstack/react-query';
import { z } from 'zod';
import { hasStatus } from '@/shared/api/errors';
import { fetchAllPages } from '@/shared/api/fetchAllPages';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const EVENTS_PAGE_SIZE = 20;
export const MAX_EVENTS_SEARCHED = 500;

export const eventsKey = ['events'] as const;

const eventSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  venue: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  status: z.enum(['on_sale', 'paused', 'cancelled']).default('on_sale'),
  cancel_reason: z.string().nullish(),
});

export type TicketEvent = z.infer<typeof eventSchema>;

interface EventListQuery {
  upcoming: boolean;
  offset: number;
}

export function useEventList({ upcoming, offset }: EventListQuery) {
  return useQuery({
    queryKey: [...eventsKey, 'list', { upcoming, offset }],
    queryFn: ({ signal }) =>
      request('/events', {
        query: {
          limit: EVENTS_PAGE_SIZE,
          offset,
          upcoming: upcoming || undefined,
        },
        schema: pageOf(eventSchema),
        signal,
      }),
    placeholderData: keepPreviousData,
  });
}

function eventQuery(eventId: string) {
  return queryOptions({
    queryKey: [...eventsKey, eventId],
    queryFn: ({ signal }) =>
      request(`/events/${encodeURIComponent(eventId)}`, {
        schema: eventSchema,
        signal,
      }),
    staleTime: 5 * 60_000,
  });
}

export function useEvent(eventId: string, enabled = true) {
  return useQuery({ ...eventQuery(eventId), enabled });
}

export function useEventsById(eventIds: string[]) {
  const ids = [...new Set(eventIds)];
  const results = useQueries({ queries: ids.map(eventQuery) });
  return new Map(ids.map((id, index) => [id, results[index]]));
}

export function isMissingEvent(error: unknown): boolean {
  return hasStatus(error, 404) || hasStatus(error, 400);
}

export function useRecentEvents() {
  return useQuery({
    queryKey: [...eventsKey, 'recent'],
    queryFn: async ({ signal }) => {
      const page = await request('/events', {
        query: { limit: 100 },
        schema: pageOf(eventSchema),
        signal,
      });
      return page.data;
    },
  });
}

export function useAllEvents(upcoming: boolean, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...eventsKey, 'all', { upcoming }],
    queryFn: async ({ signal }) => {
      let total = 0;
      const events = await fetchAllPages(
        async (offset) => {
          const page = await request('/events', {
            query: { limit: 100, offset, upcoming: upcoming || undefined },
            schema: pageOf(eventSchema),
            signal,
          });
          total = page.pagination.total;
          const searched = Math.min(total, MAX_EVENTS_SEARCHED);
          return {
            ...page,
            pagination: { ...page.pagination, total: searched },
          };
        },
        { keyOf: (event) => event.id },
      );
      return { events, total };
    },
  });
}
