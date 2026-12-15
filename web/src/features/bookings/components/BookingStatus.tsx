import type { ReactNode } from 'react';
import { Button } from '@/shared/ui/Button';
import { Notice } from '@/shared/ui/Notice';
import type { Booking } from '../api/bookings';
import { describeFailure } from '../model/messages';
import { HeldBooking } from './HeldBooking';

interface BookingStatusProps {
  booking: Booking;
  receivedAt: number;
  onStatusChange?: (booking: Booking) => void;
  renderHeld?: (booking: Booking, receivedAt: number) => ReactNode;
  stoppedFollowing: boolean;
  onCheckAgain: () => void;
}

export function BookingStatus({
  booking,
  receivedAt,
  onStatusChange,
  renderHeld,
  stoppedFollowing,
  onCheckAgain,
}: BookingStatusProps) {
  if (booking.status === 'held') {
    return renderHeld ? (
      renderHeld(booking, receivedAt)
    ) : (
      <HeldBooking
        booking={booking}
        receivedAt={receivedAt}
        onStatusChange={onStatusChange}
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
