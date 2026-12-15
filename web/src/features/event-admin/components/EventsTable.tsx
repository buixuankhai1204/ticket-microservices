import { Link } from 'react-router';
import { hasStatus } from '@/shared/api/errors';
import { formatEventTime, parseTime } from '@/shared/lib/dates';
import { useSortParam } from '@/shared/lib/useSortParam';
import { Button } from '@/shared/ui/Button';
import { DataTable, type DataColumn } from '@/shared/ui/DataTable';
import { ErrorState } from '@/shared/ui/ErrorState';
import { FilterChips, type FilterChip } from '@/shared/ui/FilterChips';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Pagination } from '@/shared/ui/Pagination';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { RefreshError } from '@/shared/ui/RefreshError';
import { useAdminEvents, type AdminEventsFilter } from '../api/events';
import type { AdminEvent } from '../model/event';
import { EVENT_STATUS_LABELS } from '../model/filters';
import { AdminStatusBadge } from './AdminStatusBadge';
import { EventsToolbar, type ChangeEventFilter } from './EventsToolbar';

const SEARCH_CHIP_LENGTH = 24;

const columns: readonly DataColumn<AdminEvent>[] = [
  {
    key: 'event',
    header: 'Event',
    className: 'min-w-32 font-medium break-words',
    sortValue: (event) => event.name,
    csv: (event) => event.name,
    cell: (event) => (
      <Link to={`/admin/events/${event.id}`} className="underline">
        {event.name}
      </Link>
    ),
  },
  {
    key: 'status',
    header: 'Status',
    sortValue: (event) => EVENT_STATUS_LABELS[event.status],
    csv: (event) => EVENT_STATUS_LABELS[event.status],
    cell: (event) => <AdminStatusBadge status={event.status} />,
  },
  {
    key: 'starts',
    header: 'Starts',
    sortValue: (event) => parseTime(event.starts_at),
    csv: (event) => event.starts_at,
    cell: (event) => formatEventTime(event.starts_at),
  },
  {
    key: 'venue',
    header: 'Venue',
    className: 'break-words',
    sortValue: (event) => event.venue,
    csv: (event) => event.venue,
    cell: (event) => event.venue,
  },
  {
    key: 'sold',
    header: 'Sold',
    numeric: true,
    sortValue: (event) => event.seats.booked,
    csv: (event) => event.seats.booked,
    csvHeader: 'Tickets sold',
    cell: (event) => (
      <ProgressBar
        label={`Tickets sold for ${event.name}`}
        value={event.seats.booked}
        max={event.seats.capacity}
      />
    ),
  },
];

interface EventsTableProps {
  filter: AdminEventsFilter;
  onFilterChange: ChangeEventFilter;
  onClearFilters: () => void;
  onOffsetChange: (offset: number) => void;
}

function filterChips(
  filter: AdminEventsFilter,
  onChange: ChangeEventFilter,
): FilterChip[] {
  const chips: FilterChip[] = [];
  if (filter.status) {
    chips.push({
      key: 'status',
      label: `Status: ${EVENT_STATUS_LABELS[filter.status]}`,
      onRemove: () => onChange({ status: undefined }),
    });
  }
  if (filter.q) {
    const text = [...filter.q];
    chips.push({
      key: 'q',
      label:
        text.length > SEARCH_CHIP_LENGTH
          ? `Search: ${text.slice(0, SEARCH_CHIP_LENGTH).join('')}…`
          : `Search: ${filter.q}`,
      description:
        text.length > SEARCH_CHIP_LENGTH ? `Search: ${filter.q}` : undefined,
      onRemove: () => onChange({ q: undefined }),
    });
  }
  if (filter.when) {
    chips.push({
      key: 'when',
      label: `When: ${filter.when === 'past' ? 'Past' : 'Upcoming'}`,
      onRemove: () => onChange({ when: undefined }),
    });
  }
  return chips;
}

export function EventsTable({
  filter,
  onFilterChange,
  onClearFilters,
  onOffsetChange,
}: EventsTableProps) {
  const { data, error, isPending, isPlaceholderData, refetch } =
    useAdminEvents(filter);
  const [sort, setSort] = useSortParam();

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }

  const chips = filterChips(filter, onFilterChange);

  return (
    <div className="flex flex-col gap-4">
      <EventsToolbar filter={filter} onChange={onFilterChange} />
      <FilterChips chips={chips} total={data?.pagination.total} noun="event" />
      {error && data && (
        <RefreshError
          what="The event list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <DataTable
        label="Events"
        columns={columns}
        rows={data?.data}
        rowKey={(event) => event.id}
        rowLabel={(event) => event.name}
        loading={isPending || isPlaceholderData}
        error={
          error && !data ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : undefined
        }
        empty={
          <div className="flex flex-col items-center gap-2">
            <p>
              {chips.length > 0 ? 'No events match.' : 'No events to show.'}
            </p>
            {chips.length > 0 ? (
              <Button variant="ghost" onClick={onClearFilters}>
                Clear filters
              </Button>
            ) : (
              <Link to="/admin/events/new" className="font-medium underline">
                Create an event
              </Link>
            )}
          </div>
        }
        sort={sort}
        onSortChange={setSort}
        exportName="events"
      />
      {data && <Pagination page={data.pagination} onChange={onOffsetChange} />}
    </div>
  );
}
