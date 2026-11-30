import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { menuKey } from '@/features/addons/api/menu';
import { orderKeys } from '@/features/addons/api/orders';
import { OrderComposer } from '@/features/addons/components/OrderComposer';
import type { Booking } from '@/features/bookings/api/bookings';
import { BookingBadge } from '@/features/bookings/components/BookingBadge';
import { CancelBooking } from '@/features/bookings/components/CancelBooking';
import { FollowedBooking } from '@/features/bookings/components/FollowedBooking';
import { EventName } from '@/features/events/components/EventName';
import { seatMapKey } from '@/features/seats/api/seats';
import { BookedSeats } from '@/features/seats/components/BookedSeats';
import { formatDateTime } from '@/shared/lib/dates';
import { PageHeading } from '@/shared/ui/PageHeading';

export function BookingPage() {
  const { bookingId = '' } = useParams();
  const client = useQueryClient();
  const navigate = useNavigate();
  const seatsChanged = (booking: Booking) => {
    void client.invalidateQueries({ queryKey: seatMapKey(booking.event_id) });
  };
  const cancelled = (booking: Booking) => {
    seatsChanged(booking);
    void client.invalidateQueries({ queryKey: menuKey(booking.event_id) });
    void client.invalidateQueries({ queryKey: orderKeys.lists });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your booking" />
      <FollowedBooking
        key={bookingId}
        bookingId={bookingId}
        onSettled={seatsChanged}
      >
        {(booking) => (
          <>
            <section
              aria-label="Booking details"
              className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4"
            >
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
                <dt className="font-semibold">Event</dt>
                <dd>
                  <EventName eventId={booking.event_id} />
                </dd>
                <dt className="font-semibold">Status</dt>
                <dd>
                  <BookingBadge status={booking.status} />
                </dd>
                <dt className="font-semibold">Booked</dt>
                <dd>{formatDateTime(booking.created_at)}</dd>
              </dl>
              <h2 className="font-semibold">Seats</h2>
              <BookedSeats
                eventId={booking.event_id}
                seatIds={booking.seat_ids}
              />
            </section>
            {booking.status === 'confirmed' && (
              <section
                aria-labelledby="addons-heading"
                className="flex flex-col gap-3"
              >
                <h2 id="addons-heading" className="text-xl font-semibold">
                  Add food, drinks and more
                </h2>
                <OrderComposer
                  bookingId={booking.id}
                  eventId={booking.event_id}
                  onUnknownOutcome={() => {
                    void navigate('/orders', {
                      state: { unknownOrder: true },
                    });
                  }}
                />
              </section>
            )}
            <CancelBooking
              booking={booking}
              onCancelled={cancelled}
              onUnconfirmed={cancelled}
            />
          </>
        )}
      </FollowedBooking>
    </div>
  );
}
