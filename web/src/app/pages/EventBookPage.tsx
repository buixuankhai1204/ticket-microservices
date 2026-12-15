import { Link } from 'react-router';
import { whyNotBookable } from '@/features/events/model/whyNotBookable';
import { SeatAvailability } from '@/features/seats/components/SeatAvailability';
import { PageHeading } from '@/shared/ui/PageHeading';
import { Notice } from '@/shared/ui/Notice';
import { EventGate } from './event/EventGate';
import { EventSeats } from './event/EventSeats';

export function EventBookPage() {
  return (
    <EventGate>
      {(event) => {
        const notBookable = whyNotBookable(event);
        return (
          <div className="flex flex-col gap-6">
            <PageHeading title={`Book tickets for ${event.name}`}>
              <Link
                to={`/events/${encodeURIComponent(event.id)}`}
                className="text-small underline"
              >
                Back to the event
              </Link>
            </PageHeading>
            {notBookable ? (
              <Notice tone="warning">{notBookable}</Notice>
            ) : (
              <>
                <SeatAvailability eventId={event.id} />
                <EventSeats key={event.id} eventId={event.id} />
              </>
            )}
          </div>
        );
      }}
    </EventGate>
  );
}
