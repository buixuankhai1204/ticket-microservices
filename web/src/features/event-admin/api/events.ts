import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { request } from '@/shared/api/http';
import { adminEventPageSchema, type AdminEvent } from '../model/event';

export const ADMIN_EVENTS_PAGE_SIZE = 20;
export const adminEventsKey = ['admin', 'events'] as const;

export type AdminEventStatus = AdminEvent['status'];

export interface AdminEventsFilter {
  status?: AdminEventStatus;
  q?: string;
  when?: 'upcoming' | 'past';
  limit?: number;
  offset: number;
}

export function listAdminEvents(
  filter: AdminEventsFilter,
  signal?: AbortSignal,
) {
  return request('/admin/events', {
    query: { ...filter, limit: filter.limit ?? ADMIN_EVENTS_PAGE_SIZE },
    schema: adminEventPageSchema,
    cache: 'no-store',
    signal,
  });
}

export function useAdminEvents(filter: AdminEventsFilter) {
  return useQuery({
    queryKey: [...adminEventsKey, 'list', filter],
    queryFn: ({ signal }) => listAdminEvents(filter, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}
