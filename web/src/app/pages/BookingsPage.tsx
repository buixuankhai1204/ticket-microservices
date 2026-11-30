import { useLocation } from 'react-router';
import { BookingList } from '@/features/bookings/components/BookingList';
import { EventName } from '@/features/events/components/EventName';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';

export function BookingsPage() {
  const { state } = useLocation();
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My bookings" />
      {state?.unknownBooking && (
        <Notice tone="warning">
          We could not confirm whether your booking was made. Check this list
          before you book again.
        </Notice>
      )}
      <BookingList
        offset={offset}
        onOffsetChange={setOffset}
        renderEventName={(eventId) => <EventName eventId={eventId} />}
      />
    </div>
  );
}
