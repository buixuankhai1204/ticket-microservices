import type { Booking } from '@/features/bookings/api/bookings';
import { StartAgain } from './StartAgain';

const SEATS_LOST = ['seat_unavailable', 'reservation_timeout'];
const HOLD_LOST = 'hold_expired';

export function ChooseSeatsAgain({ booking }: { booking: Booking }) {
  if (booking.status !== 'cancelled') {
    return null;
  }
  if (booking.failure_reason === HOLD_LOST) {
    return <StartAgain booking={booking} label="Start again" />;
  }
  if (!SEATS_LOST.includes(booking.failure_reason ?? '')) {
    return null;
  }
  return <StartAgain booking={booking} />;
}
