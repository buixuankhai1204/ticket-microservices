import { cn } from '@/shared/ui/cn';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { useEventList } from '../api/events';
import { EventGrid, EventGridSkeleton } from './EventGrid';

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
    return <EventGridSkeleton label="Loading events" />;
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
        <EventGrid
          events={data.data}
          className={cn(isPlaceholderData && 'opacity-60')}
        />
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
