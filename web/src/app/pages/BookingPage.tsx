import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { menuKey } from '@/features/addons/api/menu';
import { orderKeys } from '@/features/addons/api/orders';
import type { Booking } from '@/features/bookings/api/bookings';
import { CancelBooking } from '@/features/bookings/components/CancelBooking';
import { FollowedBooking } from '@/features/bookings/components/FollowedBooking';
import { seatMapKey } from '@/features/seats/api/seats';
import { PageHeading } from '@/shared/ui/PageHeading';
import { BookingAddOns } from './booking/BookingAddOns';
import { BookingStepper } from './booking/BookingStepper';
import { ChooseSeatsAgain } from './booking/ChooseSeatsAgain';
import { StarDiscount } from './booking/StarDiscount';
import { stepOf } from './booking/stepOf';
import { TicketStub } from './booking/TicketStub';

export function BookingPage() {
  const { bookingId = '' } = useParams();
  const client = useQueryClient();
  const navigate = useNavigate();
  const statusChanged = (booking: Booking) => {
    void client.invalidateQueries({ queryKey: seatMapKey(booking.event_id) });
    void client.invalidateQueries({ queryKey: orderKeys.booking(booking.id) });
  };
  const cancelled = (booking: Booking) => {
    statusChanged(booking);
    void client.invalidateQueries({ queryKey: menuKey(booking.event_id) });
    void client.invalidateQueries({ queryKey: orderKeys.lists });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your booking" />
      <FollowedBooking
        key={bookingId}
        bookingId={bookingId}
        onStatusChange={statusChanged}
        renderHeader={(booking) => {
          const step = stepOf(booking.status);
          return step === null ? null : <BookingStepper current={step} />;
        }}
      >
        {(booking) => (
          <>
            <ChooseSeatsAgain booking={booking} />
            <TicketStub booking={booking} />
            <StarDiscount booking={booking} />
            {booking.status !== 'pending' && (
              <BookingAddOns
                booking={booking}
                onUnknownOutcome={() => {
                  void navigate('/orders', { state: { unknownOrder: true } });
                }}
              />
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
