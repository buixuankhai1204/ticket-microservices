import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import {
  EVENTS_PAGE_SIZE,
  MAX_EVENTS_SEARCHED,
  useAllEvents,
} from '../api/events';
import { matchesQuery, soonestFirst } from '../model/search';
import { EventCard } from './EventCard';

interface EventSearchProps {
  query: string;
  upcoming: boolean;
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function EventSearch({
  query,
  upcoming,
  offset,
  onOffsetChange,
}: EventSearchProps) {
  const { data, error, isPending, refetch } = useAllEvents(upcoming);

  if (isPending) {
    return <LoadingState label="Searching events" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const found = soonestFirst(
    data.events.filter((event) => matchesQuery(event, query)),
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
        <EmptyState title={`Nothing matches “${query}”`}>
          Try a shorter search or another venue.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {found.slice(offset, offset + EVENTS_PAGE_SIZE).map((event) => (
            <li key={event.id} className="min-w-0">
              <EventCard event={event} />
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
