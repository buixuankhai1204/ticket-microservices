import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import {
  EVENTS_PAGE_SIZE,
  MAX_EVENTS_SEARCHED,
  useAllEvents,
} from '../api/events';
import { matchesQuery, soonestFirst } from '../model/search';
import { happensWithin, type When } from '../model/when';
import { EventGridSkeleton } from './EventGrid';
import { EventRow } from './EventRow';

interface EventSearchProps {
  query: string;
  when: When;
  upcoming: boolean;
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function EventSearch({
  query,
  when,
  upcoming,
  offset,
  onOffsetChange,
}: EventSearchProps) {
  const { data, error, isPending, refetch } = useAllEvents(
    upcoming || when !== 'any',
  );

  if (isPending) {
    return <EventGridSkeleton label="Searching events" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const found = soonestFirst(
    data.events.filter(
      (event) => matchesQuery(event, query) && happensWithin(event, when),
    ),
  );
  const total = found.length;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The search results"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.total > MAX_EVENTS_SEARCHED && (
        <Notice tone="warning">
          Only the first {MAX_EVENTS_SEARCHED} of {data.total.toLocaleString()}{' '}
          events were searched.
        </Notice>
      )}
      <output className="text-sm text-slate-600">
        {total} {total === 1 ? 'event' : 'events'} found
      </output>
      {total === 0 ? (
        <EmptyState
          title={
            query ? `Nothing matches “${query}”` : 'No events on these dates'
          }
        >
          Try other dates, a shorter search or another venue.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {found.slice(offset, offset + EVENTS_PAGE_SIZE).map((event) => (
            <li key={event.id}>
              <EventRow event={event} />
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={{
          limit: EVENTS_PAGE_SIZE,
          offset,
          total,
          has_more: offset + EVENTS_PAGE_SIZE < total,
        }}
        onChange={onOffsetChange}
      />
    </div>
  );
}
