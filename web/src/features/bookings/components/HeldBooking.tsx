import type { Booking } from '../api/bookings';
import { ConfirmBooking } from './ConfirmBooking';
import { HoldCountdown } from './HoldCountdown';

interface HeldBookingProps {
  booking: Booking;
  receivedAt: number;
  onStatusChange?: (booking: Booking) => void;
}

export function HeldBooking({
  booking,
  receivedAt,
  onStatusChange,
}: HeldBookingProps) {
  return (
    <div className="flex flex-col items-start gap-3">
      <HoldCountdown booking={booking} receivedAt={receivedAt} />
      <ConfirmBooking
        booking={booking}
        receivedAt={receivedAt}
        onStatusChange={onStatusChange}
      />
    </div>
  );
}
