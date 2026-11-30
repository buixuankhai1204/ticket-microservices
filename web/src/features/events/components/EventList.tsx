import { Link } from 'react-router';
import { formatEventTime } from '@/shared/lib/dates';
import { Badge } from '@/shared/ui/Badge';
import { cn } from '@/shared/ui/cn';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useEventList } from '../api/events';
import { hasEnded } from '../model/ended';

interface EventListProps {
  upcoming: boolean;
  offset: number;
  onOffsetChange: (offset: number) => void;
}

export function EventList({
  upcoming,
  offset,
  onOffsetChange,
}: EventListProps) {
  const { data, error, isPending, isPlaceholderData, refetch } = useEventList({
    upcoming,
    offset,
  });

  if (isPending) {
    return <LoadingState label="Loading events" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={isPlaceholderData}>
      {error && (
        <RefreshError
          what="The event list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.data.length === 0 ? (
        <EmptyState title="No events to show" />
      ) : (
        <ul
          className={cn(
            'grid gap-3 sm:grid-cols-2',
            isPlaceholderData && 'opacity-60',
          )}
        >
          {data.data.map((event) => (
            <li key={event.id} className="min-w-0">
              <Link
                to={`/events/${event.id}`}
                className="flex h-full flex-col gap-1 rounded-lg border border-slate-200 bg-white p-4 hover:border-indigo-700 focus-visible:outline-2 focus-visible:outline-indigo-700"
              >
                <span className="font-semibold break-words">{event.name}</span>
                {hasEnded(event) && (
                  <span>
                    <Badge tone="neutral">Ended</Badge>
                  </span>
                )}
                <span className="text-sm break-words">{event.venue}</span>
                <span className="text-sm text-slate-600">
                  {formatEventTime(event.starts_at)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
