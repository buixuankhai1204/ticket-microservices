import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import type { Booking } from '../api/bookings';
import { describeFailure } from '../model/messages';
import { HeldBooking } from './HeldBooking';

interface BookingStatusProps {
  booking: Booking;
  receivedAt: number;
  onConfirmed?: (booking: Booking) => void;
  stoppedFollowing: boolean;
  onCheckAgain: () => void;
}

export function BookingStatus({
  booking,
  receivedAt,
  onConfirmed,
  stoppedFollowing,
  onCheckAgain,
}: BookingStatusProps) {
  if (booking.status === 'held') {
    return (
      <HeldBooking
        booking={booking}
        receivedAt={receivedAt}
        onConfirmed={onConfirmed}
      />
    );
  }
  if (booking.status === 'confirmed') {
    return <Notice tone="success">Your booking is confirmed.</Notice>;
  }
  if (booking.status === 'cancelled') {
    return (
      <Notice
        tone={booking.failure_reason === 'user_cancelled' ? 'info' : 'danger'}
      >
        {describeFailure(booking.failure_reason)}
      </Notice>
    );
  }
  if (stoppedFollowing) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Notice tone="warning">
          This is taking longer than usual. Your booking is still pending.
        </Notice>
        <Button variant="secondary" onClick={onCheckAgain}>
          Check again
        </Button>
      </div>
    );
  }
  return (
    <Notice>
      <span className="mr-2 inline-block size-3 animate-spin rounded-full border-2 border-indigo-700 border-t-transparent align-middle motion-reduce:animate-none" />
      Reserving your seats…
    </Notice>
  );
}
