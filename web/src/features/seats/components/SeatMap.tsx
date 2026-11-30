import { TooManyItemsError } from '@/shared/api/fetchAllPages';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import { MAX_SEAT_MAP_SIZE, useSeatMap } from '../api/seats';
import { SeatGrid, type SeatChoice } from './SeatGrid';
import { SeatLegend } from './SeatLegend';

export function SeatMap({
  eventId,
  ...choice
}: SeatChoice & { eventId: string }) {
  const { data: seats, error, isPending, refetch } = useSeatMap(eventId);

  if (isPending) {
    return <LoadingState label="Loading the seat map" />;
  }
  if (!seats) {
    return error instanceof TooManyItemsError ? (
      <Notice tone="warning">
        This venue has {error.total.toLocaleString()} seats. The seat map
        supports up to {MAX_SEAT_MAP_SIZE.toLocaleString()} for now.
      </Notice>
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }
  if (seats.length === 0) {
    return <EmptyState title="This event has no seats" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <ErrorState
          error={error}
          message="The seat map could not be refreshed and may be out of date."
          onRetry={() => refetch()}
        />
      )}
      <SeatLegend />
      <SeatGrid seats={seats} {...choice} />
    </div>
  );
}
