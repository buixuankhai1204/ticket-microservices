import type { AdminEvent } from './event';

export type AdminEventStatus = AdminEvent['status'];

export const EVENT_STATUS_LABELS: Record<AdminEventStatus, string> = {
  on_sale: 'On sale',
  paused: 'Paused',
  draft: 'Draft',
  cancelled: 'Cancelled',
};

export const EVENT_STATUSES = Object.keys(
  EVENT_STATUS_LABELS,
) as AdminEventStatus[];

export const MAX_SEARCH_LENGTH = 100;

const periods = ['upcoming', 'past'] as const;

export interface EventListFilter {
  status?: AdminEventStatus;
  q?: string;
  when?: (typeof periods)[number];
}

export function readEventListFilter(params: URLSearchParams): EventListFilter {
  const text = params.get('q')?.trim() ?? '';
  return {
    status: EVENT_STATUSES.find((status) => status === params.get('status')),
    q: [...text].slice(0, MAX_SEARCH_LENGTH).join('') || undefined,
    when: periods.find((period) => period === params.get('when')),
  };
}
