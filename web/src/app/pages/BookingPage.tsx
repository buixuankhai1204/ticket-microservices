import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { menuKey } from '@/features/addons/api/menu';
import { orderKeys } from '@/features/addons/api/orders';
import type { Booking } from '@/features/bookings/api/bookings';
import { CancelBooking } from '@/features/bookings/components/CancelBooking';
import { FollowedBooking } from '@/features/bookings/components/FollowedBooking';
import { HoldCountdown } from '@/features/bookings/components/HoldCountdown';
import { seatMapKey } from '@/features/seats/api/seats';
import { PageHeading } from '@/shared/ui/PageHeading';
import { BookingAddOns } from './booking/BookingAddOns';
import { BookingStepper } from './booking/BookingStepper';
import { ChooseSeatsAgain } from './booking/ChooseSeatsAgain';
import { FoodStep } from './booking/FoodStep';
import { ReviewStep } from './booking/ReviewStep';
import { StarDiscount } from './booking/StarDiscount';
import { StartAgain } from './booking/StartAgain';
import { stepOf } from './booking/stepOf';
import { TicketStub } from './booking/TicketStub';

const REVIEW_STEP = 2;

export function BookingPage() {
  const { bookingId = '' } = useParams();
  return <BookingFlow key={bookingId} bookingId={bookingId} />;
}

function BookingFlow({ bookingId }: { bookingId: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [reviewing, setReviewing] = useState(false);
  const statusChanged = (booking: Booking) => {
    void client.invalidateQueries({ queryKey: seatMapKey(booking.event_id) });
    void client.invalidateQueries({ queryKey: orderKeys.booking(booking.id) });
  };
  const cancelled = (booking: Booking) => {
    statusChanged(booking);
    void client.invalidateQueries({ queryKey: menuKey(booking.event_id) });
    void client.invalidateQueries({ queryKey: orderKeys.lists });
  };
  const unknownOrder = () => {
    void navigate('/orders', { state: { unknownOrder: true } });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your ticket" />
      <FollowedBooking
        bookingId={bookingId}
        onStatusChange={statusChanged}
        renderHeader={(booking) => {
          const step = stepOf(booking.status);
          if (step === null) {
            return null;
          }
          return (
            <BookingStepper
              current={
                booking.status === 'held' && reviewing ? REVIEW_STEP : step
              }
            />
          );
        }}
        renderHeld={(booking, receivedAt) => (
          <HoldCountdown
            booking={booking}
            receivedAt={receivedAt}
            expiredAction={<StartAgain booking={booking} label="Start again" />}
          />
        )}
      >
        {(booking, receivedAt) => {
          if (booking.status === 'held') {
            return reviewing ? (
              <ReviewStep
                booking={booking}
                receivedAt={receivedAt}
                onBack={() => setReviewing(false)}
                onStatusChange={statusChanged}
                onReleased={cancelled}
                onCancelled={cancelled}
              />
            ) : (
              <FoodStep
                booking={booking}
                onNext={() => setReviewing(true)}
                onReleased={cancelled}
                onUnknownOutcome={unknownOrder}
              />
            );
          }
          return (
            <>
              <ChooseSeatsAgain booking={booking} />
              <TicketStub booking={booking} />
              <StarDiscount booking={booking} />
              {booking.status !== 'pending' && (
                <BookingAddOns
                  booking={booking}
                  onUnknownOutcome={unknownOrder}
                />
              )}
              <CancelBooking
                booking={booking}
                onCancelled={cancelled}
                onUnconfirmed={cancelled}
              />
            </>
          );
        }}
      </FollowedBooking>
    </div>
  );
}
