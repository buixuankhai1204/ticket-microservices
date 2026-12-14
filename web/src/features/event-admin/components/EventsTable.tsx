import { Link } from 'react-router';
import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Pagination } from '@/shared/ui/Pagination';
import { ProgressBar } from '@/shared/ui/ProgressBar';
import { RefreshError } from '@/shared/ui/RefreshError';
import { Table, TableEmptyState, TableLoadingState } from '@/shared/ui/Table';
import { useAdminEvents, type AdminEventsFilter } from '../api/events';
import { EVENT_STATUS_LABELS, type AdminEventStatus } from '../model/filters';
import { EventsToolbar, type ChangeEventFilter } from './EventsToolbar';

const columns = ['Event', 'Status', 'Starts', 'Venue', 'Sold'];

const tones: Record<AdminEventStatus, 'success' | 'warning' | 'neutral'> = {
  on_sale: 'success',
  paused: 'warning',
  draft: 'neutral',
  cancelled: 'neutral',
};

interface EventsTableProps {
  filter: AdminEventsFilter;
  onFilterChange: ChangeEventFilter;
  onClearFilters: () => void;
  onOffsetChange: (offset: number) => void;
}

export function EventsTable({
  filter,
  onFilterChange,
  onClearFilters,
  onOffsetChange,
}: EventsTableProps) {
  const { data, error, isPending, refetch } = useAdminEvents(filter);

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }

  const filtered = Boolean(filter.status || filter.q || filter.when);

  return (
    <div className="flex flex-col gap-4">
      <EventsToolbar filter={filter} onChange={onFilterChange} />
      {error && data && (
        <RefreshError
          what="The event list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {error && !data && <ErrorState error={error} onRetry={() => refetch()} />}
      {(isPending || data) && (
        <Table label="Events" columns={columns}>
          {isPending && (
            <TableLoadingState
              columnCount={columns.length}
              label="Loading events"
            />
          )}
          {data?.data.length === 0 && (
            <TableEmptyState columnCount={columns.length}>
              <p>{filtered ? 'No events match.' : 'No events to show.'}</p>
              {filtered ? (
                <Button variant="ghost" onClick={onClearFilters}>
                  Clear filters
                </Button>
              ) : (
                <Link to="/admin/events/new" className="font-medium underline">
                  Create an event
                </Link>
              )}
            </TableEmptyState>
          )}
          {data?.data.map((event) => (
            <tr key={event.id}>
              <td className="min-w-32 font-medium break-words">{event.name}</td>
              <td>
                <Badge tone={tones[event.status]}>
                  {EVENT_STATUS_LABELS[event.status]}
                </Badge>
              </td>
              <td>{formatEventTime(event.starts_at)}</td>
              <td className="break-words">{event.venue}</td>
              <td className="text-right tabular-nums">
                <ProgressBar
                  label={`Tickets sold for ${event.name}`}
                  value={event.seats.booked}
                  max={event.seats.capacity}
                />
              </td>
            </tr>
          ))}
        </Table>
      )}
      {data && <Pagination page={data.pagination} onChange={onOffsetChange} />}
    </div>
  );
}
