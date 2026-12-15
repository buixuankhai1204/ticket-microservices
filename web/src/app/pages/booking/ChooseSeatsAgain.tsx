import { Link } from 'react-router';
import type { Booking } from '@/features/bookings/api/bookings';
import { rememberSeatChoice } from '@/shared/session/savedChoices';
import { buttonClass } from '@/shared/ui/Button';

const SEATS_LOST = ['seat_unavailable', 'reservation_timeout'];

export function ChooseSeatsAgain({ booking }: { booking: Booking }) {
  if (
    booking.status !== 'cancelled' ||
    !SEATS_LOST.includes(booking.failure_reason ?? '')
  ) {
    return null;
  }
  return (
    <Link
      to={`/events/${encodeURIComponent(booking.event_id)}/book`}
      className={buttonClass()}
      onClick={() => rememberSeatChoice(booking.event_id, booking.seat_ids)}
    >
      Choose seats again
    </Link>
  );
}
