import {
  keepPreviousData,
  queryOptions,
  skipToken,
  useQueries,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query';
import { z } from 'zod';
import { fetchAllPages } from '@/shared/api/fetchAllPages';
import { request } from '@/shared/api/http';
import type { LifecycleAction } from '../model/actions';
import type { EventDetailsRequest } from '../model/details';
import {
  adminEventDetailSchema,
  adminEventPageSchema,
  type AdminEventDetail,
} from '../model/event';
import type { AdminEventStatus, EventListFilter } from '../model/filters';
import { eventHistoryPageSchema } from '../model/history';
import { eventSummarySchema } from '../model/summary';

export const ADMIN_EVENTS_PAGE_SIZE = 20;
export const MAX_UPCOMING_EVENTS = 500;
export const EVENT_HISTORY_PAGE_SIZE = 20;
export const adminEventsKey = ['admin', 'events'] as const;

export interface AdminEventsFilter extends EventListFilter {
  limit?: number;
  offset: number;
}

export function listAdminEvents(
  filter: AdminEventsFilter,
  signal?: AbortSignal,
) {
  return request('/admin/events', {
    query: {
      ...filter,
      q: filter.q?.trim() || undefined,
      limit: filter.limit ?? ADMIN_EVENTS_PAGE_SIZE,
    },
    schema: adminEventPageSchema,
    cache: 'no-store',
    signal,
  });
}

function adminEventsQuery(filter: AdminEventsFilter) {
  return queryOptions({
    queryKey: [...adminEventsKey, 'list', filter],
    queryFn: ({ signal }) => listAdminEvents(filter, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useAdminEvents(filter: AdminEventsFilter) {
  return useQuery(adminEventsQuery(filter));
}

export function useUpcomingAdminEvents() {
  return useQuery({
    queryKey: [...adminEventsKey, 'upcoming'],
    queryFn: async ({ signal }) => {
      let total = 0;
      const events = await fetchAllPages(
        async (offset) => {
          const page = await listAdminEvents(
            { when: 'upcoming', limit: 100, offset },
            signal,
          );
          total = page.pagination.total;
          return {
            ...page,
            pagination: {
              ...page.pagination,
              total: Math.min(total, MAX_UPCOMING_EVENTS),
            },
          };
        },
        { keyOf: (event) => event.id, maxItems: MAX_UPCOMING_EVENTS },
      );
      return { events, total };
    },
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export function useAdminEventCounts(
  statuses: (AdminEventStatus | undefined)[],
  { q, when }: EventListFilter,
) {
  return useQueries({
    queries: statuses.map((status) =>
      adminEventsQuery({ status, q, when, limit: 1, offset: 0 }),
    ),
    combine: (results) => results.map(({ data }) => data?.pagination.total),
  });
}

function adminEventKey(eventId: string | undefined) {
  return [...adminEventsKey, 'detail', eventId] as const;
}

function getAdminEvent(eventId: string, signal: AbortSignal) {
  return request(`/admin/events/${encodeURIComponent(eventId)}`, {
    schema: adminEventDetailSchema,
    cache: 'no-store',
    signal,
  });
}

export function useAdminEvent(eventId: string | undefined) {
  return useQuery({
    queryKey: adminEventKey(eventId),
    queryFn: eventId
      ? ({ signal }) => getAdminEvent(eventId, signal)
      : skipToken,
    staleTime: 0,
  });
}

export async function fetchLatestAdminEvent(
  client: QueryClient,
  eventId: string,
) {
  const queryKey = adminEventKey(eventId);
  await client.cancelQueries({ queryKey });
  return client.fetchQuery({
    queryKey,
    queryFn: ({ signal }) => getAdminEvent(eventId, signal),
    staleTime: 0,
  });
}

export function storeAdminEvent(client: QueryClient, event: AdminEventDetail) {
  client.setQueryData(adminEventKey(event.id), event);
}

export function useEventSummary(eventId: string) {
  return useQuery({
    queryKey: [...adminEventsKey, 'summary', eventId],
    queryFn: ({ signal }) =>
      request(`/admin/events/${encodeURIComponent(eventId)}/summary`, {
        schema: eventSummarySchema,
        cache: 'no-store',
        signal,
      }),
    staleTime: 0,
  });
}

export function useEventHistory(eventId: string, offset: number) {
  return useQuery({
    queryKey: [...adminEventsKey, 'history', eventId, offset],
    queryFn: ({ signal }) =>
      request(`/admin/events/${encodeURIComponent(eventId)}/history`, {
        query: { limit: EVENT_HISTORY_PAGE_SIZE, offset },
        schema: eventHistoryPageSchema,
        cache: 'no-store',
        signal,
      }),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function updateEventDetails(
  eventId: string,
  details: EventDetailsRequest,
) {
  return request(`/admin/events/${encodeURIComponent(eventId)}`, {
    method: 'PUT',
    body: details,
    schema: adminEventDetailSchema,
  });
}

export function changeEventStatus(eventId: string, action: LifecycleAction) {
  return request(`/admin/events/${encodeURIComponent(eventId)}/${action}`, {
    method: 'POST',
    schema: z.object({ status: z.string() }),
  });
}

export function cancelEvent(eventId: string, reason: string) {
  return request(`/admin/events/${encodeURIComponent(eventId)}/cancel`, {
    method: 'POST',
    body: { reason },
    schema: z.object({ status: z.string() }),
  });
}
