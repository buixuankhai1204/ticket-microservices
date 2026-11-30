import { useParams } from 'react-router';
import { isMissingEvent, useEvent } from '@/features/events/api/events';
import { EventDetails } from '@/features/events/components/EventDetails';
import { SeatMap } from '@/features/seats/components/SeatMap';
import { ErrorState } from '@/shared/ui/ErrorState';
import { PageHeading } from '@/shared/ui/PageHeading';
import { LoadingState } from '@/shared/ui/Skeleton';
import { NotFoundPage } from './NotFoundPage';

export function EventPage() {
  const { eventId = '' } = useParams();
  const { data: event, error, isPending, refetch } = useEvent(eventId);

  if (isPending) {
    return <LoadingState label="Loading the event" />;
  }
  if (!event) {
    return isMissingEvent(error) ? (
      <NotFoundPage />
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <PageHeading title={event.name} />
        <EventDetails event={event} />
      </div>
      <section aria-labelledby="seats-heading" className="flex flex-col gap-3">
        <h2 id="seats-heading" className="text-xl font-semibold">
          Seats
        </h2>
        <SeatMap eventId={event.id} />
      </section>
    </div>
  );
}
