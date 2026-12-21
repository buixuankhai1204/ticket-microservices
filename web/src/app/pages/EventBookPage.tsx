import { Link } from 'react-router';
import { NotBookableNotice } from '@/features/events/components/NotBookableNotice';
import { whyNotBookable } from '@/features/events/model/whyNotBookable';
import { SeatAvailability } from '@/features/seats/components/SeatAvailability';
import { PageHeading } from '@/shared/ui/PageHeading';
import { EventGate } from './event/EventGate';
import { BookingStepper } from './booking/BookingStepper';
import { SeatsStep } from './booking/SeatsStep';

export function EventBookPage() {
  return (
    <EventGate>
      {(event) => {
        const notBookable = whyNotBookable(event) !== null;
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
              <NotBookableNotice event={event} />
            ) : (
              <>
                <BookingStepper current={0} />
                <SeatAvailability eventId={event.id} />
                <SeatsStep key={event.id} eventId={event.id} />
              </>
            )}
          </div>
        );
      }}
    </EventGate>
  );
}
