import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { SelectField } from '@/shared/ui/SelectField';
import {
  EVENTS_PAGE_SIZE,
  MAX_EVENTS_SEARCHED,
  useAllEvents,
} from '../api/events';
import { matchesQuery } from '../model/search';
import {
  groupEvents,
  readSort,
  SORT_OPTIONS,
  sortEvents,
  type Sort,
} from '../model/sorting';
import {
  happensBetween,
  happensWithin,
  type DateRange,
  type When,
} from '../model/when';
import { EventGridSkeleton } from './EventGrid';
import { EventRow } from './EventRow';

interface EventSearchProps {
  query: string;
  when: When;
  range: DateRange;
  sort: Sort;
  onSortChange: (sort: Sort) => void;
  upcoming: boolean;
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function EventSearch({
  query,
  when,
  range,
  sort,
  onSortChange,
  upcoming,
  offset,
  onOffsetChange,
}: EventSearchProps) {
  const { data, error, isPending, refetch } = useAllEvents(
    upcoming || (when !== 'any' && when !== 'range'),
  );

  if (isPending) {
    return <EventGridSkeleton label="Searching events" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  const found = sortEvents(
    data.events.filter(
      (event) =>
        matchesQuery(event, query) &&
        (when === 'range'
          ? happensBetween(event, range)
          : happensWithin(event, when)),
    ),
    sort,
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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <output className="text-sm text-slate-600">
          {total} {total === 1 ? 'event' : 'events'} found
        </output>
        <div className="w-44">
          <SelectField
            label="Sort by"
            value={sort}
            onChange={(change) => onSortChange(readSort(change.target.value))}
            options={[...SORT_OPTIONS]}
          />
        </div>
      </div>
      {total === 0 ? (
        <EmptyState
          title={
            query ? `Nothing matches “${query}”` : 'No events on these dates'
          }
        >
          Try other dates, a shorter search or another venue.
        </EmptyState>
      ) : (
        groupEvents(found.slice(offset, offset + EVENTS_PAGE_SIZE), sort).map(
          (group) => (
            <div key={group.events[0]?.id} className="flex flex-col gap-2">
              {group.title && (
                <h2 className="text-lg font-semibold">{group.title}</h2>
              )}
              <ul className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
                {group.events.map((event) => (
                  <li key={event.id}>
                    <EventRow event={event} />
                  </li>
                ))}
              </ul>
            </div>
          ),
        )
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
