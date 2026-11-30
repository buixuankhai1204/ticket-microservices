import { useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { FollowedBooking } from '@/features/bookings/components/FollowedBooking';
import { seatMapKey } from '@/features/seats/api/seats';
import { PageHeading } from '@/shared/ui/PageHeading';

export function BookingPage() {
  const { bookingId = '' } = useParams();
  const client = useQueryClient();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your booking" />
      <FollowedBooking
        key={bookingId}
        bookingId={bookingId}
        onSettled={(booking) => {
          void client.invalidateQueries({
            queryKey: seatMapKey(booking.event_id),
          });
        }}
      >
        {(booking) => (
          <Link
            to={`/events/${booking.event_id}`}
            className="text-sm underline"
          >
            Back to the event
          </Link>
        )}
      </FollowedBooking>
    </div>
  );
}
