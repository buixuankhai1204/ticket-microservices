import type { UseQueryResult } from '@tanstack/react-query';
import { useBookingSummary } from '@/features/booking-admin/api/adminBookings';
import { useEventSummary } from '@/features/event-admin/api/events';
import { EventFigures } from '@/features/event-admin/components/EventFigures';
import { SectionSummary } from '@/features/event-admin/components/SectionSummary';
import { hasStatus } from '@/shared/api/errors';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';

function Problem({ what, query }: { what: string; query: UseQueryResult }) {
  const { data, error, refetch } = query;
  if (!error) {
    return null;
  }
  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }
  return data ? (
    <RefreshError what={what} error={error} onRetry={() => refetch()} />
  ) : (
    <ErrorState
      error={error}
      message={`${what} could not be loaded.`}
      onRetry={() => refetch()}
    />
  );
}

export function EventOverview({ eventId }: { eventId: string }) {
  const seats = useEventSummary(eventId);
  const bookings = useBookingSummary(eventId);

  if (hasStatus(seats.error, 403)) {
    return <NoAccess />;
  }

  return (
    <div className="flex flex-col gap-4">
      <Problem what="The seat figures" query={seats} />
      <Problem what="The booking figures" query={bookings} />
      <EventFigures
        seats={{
          data: seats.data?.totals,
          pending: seats.isPending,
        }}
        bookings={{
          data: hasStatus(bookings.error, 403) ? undefined : bookings.data,
          pending: bookings.isPending,
        }}
      />
      {seats.isPending && <LoadingState label="Loading the sections" />}
      {seats.data && <SectionSummary summary={seats.data} />}
    </div>
  );
}
