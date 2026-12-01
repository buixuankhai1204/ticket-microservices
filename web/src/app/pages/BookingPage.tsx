import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { menuKey } from '@/features/addons/api/menu';
import { orderKeys } from '@/features/addons/api/orders';
import { OrderComposer } from '@/features/addons/components/OrderComposer';
import type { Booking } from '@/features/bookings/api/bookings';
import { BookingProgress } from '@/features/bookings/components/BookingProgress';
import { CancelBooking } from '@/features/bookings/components/CancelBooking';
import { FollowedBooking } from '@/features/bookings/components/FollowedBooking';
import { seatMapKey } from '@/features/seats/api/seats';
import { PageHeading } from '@/shared/ui/PageHeading';
import { TicketStub } from './booking/TicketStub';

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
        onStatusChange={seatsChanged}
      >
        {(booking) => (
          <>
            <BookingProgress status={booking.status} />
            <TicketStub booking={booking} />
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
