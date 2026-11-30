import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { hasStatus } from '@/shared/api/errors';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const EVENTS_PAGE_SIZE = 20;

export const eventsKey = ['events'] as const;

const eventSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  venue: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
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

export function useEvent(eventId: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: [...eventsKey, eventId],
    queryFn: ({ signal }) =>
      request(`/events/${encodeURIComponent(eventId)}`, {
        schema: eventSchema,
        signal,
      }),
    staleTime: 5 * 60_000,
  });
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
