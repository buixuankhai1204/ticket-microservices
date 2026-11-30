import { cn } from '@/shared/ui/cn';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useEventList } from '../api/events';
import { EventCard } from './EventCard';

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
              <EventCard event={event} />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
