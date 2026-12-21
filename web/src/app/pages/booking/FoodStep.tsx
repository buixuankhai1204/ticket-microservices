import { useBookingOrders } from '@/features/addons/api/orders';
import type { Booking } from '@/features/bookings/api/bookings';
import { Button } from '@/shared/ui/Button';
import { BookingAddOns } from './BookingAddOns';
import { ChangeSeats } from './ChangeSeats';

interface FoodStepProps {
  booking: Booking;
  onNext: () => void;
  onReleased: (booking: Booking) => void;
  onUnknownOutcome: () => void;
}

export function FoodStep({
  booking,
  onNext,
  onReleased,
  onUnknownOutcome,
}: FoodStepProps) {
  const { data } = useBookingOrders(booking.id, false);
  const ordered = data?.data.some((order) => order.status === 'placed');

  return (
    <div className="flex flex-col gap-4">
      <BookingAddOns booking={booking} onUnknownOutcome={onUnknownOutcome} />
      <div className="flex flex-wrap items-start gap-3">
        <Button onClick={onNext}>
          {ordered ? 'Continue to review' : 'Skip food and drinks'}
        </Button>
        <ChangeSeats booking={booking} onReleased={onReleased} />
      </div>
    </div>
  );
}
