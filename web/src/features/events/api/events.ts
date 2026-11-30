import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { request } from '@/shared/api/http';
import { pageOf } from '@/shared/api/page';

export const EVENTS_PAGE_SIZE = 20;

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
    queryKey: ['events', 'list', { upcoming, offset }],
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
