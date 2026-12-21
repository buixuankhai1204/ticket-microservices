import { BookingList } from '@/features/bookings/components/BookingList';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { PageHeading } from '@/shared/ui/PageHeading';
import { BookingGroups } from './bookings/BookingGroups';

export function BookingsPage() {
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="My tickets" />
      <BookingList
        offset={offset}
        onOffsetChange={setOffset}
        renderBookings={(bookings) => <BookingGroups bookings={bookings} />}
      />
    </div>
  );
}
