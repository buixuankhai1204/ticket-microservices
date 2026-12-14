import { useParams } from 'react-router';
import { EventMenu } from '@/features/addons/components/EventMenu';
import {
  isMissingEvent,
  useEvent,
  type TicketEvent,
} from '@/features/events/api/events';
import { EventAbout } from '@/features/events/components/EventAbout';
import { EventBanner } from '@/features/events/components/EventBanner';
import { MoreAtVenue } from '@/features/events/components/MoreAtVenue';
import { hasEnded } from '@/features/events/model/ended';
import { SeatAvailability } from '@/features/seats/components/SeatAvailability';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import { EventSeats } from './event/EventSeats';
import { NotFoundPage } from './NotFoundPage';

function whyNotBookable(event: TicketEvent): string | null {
  if (event.status === 'cancelled') {
    return 'This event has been cancelled, so it cannot be booked.';
  }
  if (hasEnded(event)) {
    return 'This event has ended, so it can no longer be booked.';
  }
  if (event.status === 'paused') {
    return 'Ticket sales are paused, so this event cannot be booked right now.';
  }
  return null;
}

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

  const notBookable = whyNotBookable(event);

  return (
    <div className="flex flex-col gap-6">
      <EventBanner event={event} />
      {notBookable ? (
        <Notice tone="warning">
          <p>{notBookable}</p>
          {event.status === 'cancelled' && event.cancel_reason && (
            <p className="mt-1 break-words whitespace-pre-wrap">
              Reason: {event.cancel_reason}
            </p>
          )}
        </Notice>
      ) : (
        <>
          <SeatAvailability eventId={event.id} />
          <EventSeats key={event.id} eventId={event.id} />
          <section
            aria-labelledby="menu-heading"
            className="flex flex-col gap-3"
          >
            <h2 id="menu-heading" className="text-xl font-semibold">
              Food, drinks and more
            </h2>
            <EventMenu eventId={event.id} />
          </section>
        </>
      )}
      <EventAbout description={event.description} />
      <MoreAtVenue event={event} />
    </div>
  );
}
