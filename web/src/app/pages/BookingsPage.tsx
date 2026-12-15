import { useLocation } from 'react-router';
import { BookingList } from '@/features/bookings/components/BookingList';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';
import { BookingGroups } from './bookings/BookingGroups';

export function BookingsPage() {
  const { state } = useLocation();
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="My tickets" />
      {state?.unknownBooking && (
        <Notice tone="warning">
          We could not confirm whether your booking was made. Check your tickets
          before you book again.
        </Notice>
      )}
      <BookingList
        offset={offset}
        onOffsetChange={setOffset}
        renderBookings={(bookings) => <BookingGroups bookings={bookings} />}
      />
    </div>
  );
}
