import { Link } from 'react-router';
import type { Booking } from '@/features/bookings/api/bookings';
import { rememberSeatChoice } from '@/shared/session/savedChoices';
import { buttonClass } from '@/shared/ui/Button';

interface StartAgainProps {
  booking: Booking;
  label?: string;
}

export function StartAgain({
  booking,
  label = 'Choose seats again',
}: StartAgainProps) {
  return (
    <Link
      to={`/events/${encodeURIComponent(booking.event_id)}/book`}
      className={buttonClass()}
      onClick={() => rememberSeatChoice(booking.event_id, booking.seat_ids)}
    >
      {label}
    </Link>
  );
}
