import type { ReactNode } from 'react';
import { Notice } from '@/shared/ui/Notice';
import type { Booking } from '../api/bookings';
import { formatCountdown, holdDeadline } from '../model/hold';
import { useCountdown } from '../model/useCountdown';

export const HURRY_SECONDS = 60;

interface HoldCountdownProps {
  booking: Booking;
  receivedAt: number;
  expiredAction?: ReactNode;
}

function holdMessage(remaining: number): string {
  if (remaining === 0) {
    return 'Your seat hold has expired. The seats are being released.';
  }
  if (remaining <= HURRY_SECONDS) {
    return 'Less than a minute left. Confirm now to keep your seats.';
  }
  return 'We are holding your seats. Confirm your booking before the time runs out.';
}

export function HoldCountdown({
  booking,
  receivedAt,
  expiredAction,
}: HoldCountdownProps) {
  const remaining = useCountdown(holdDeadline(booking, receivedAt));

  return (
    <div className="flex flex-col items-start gap-3">
      <Notice tone={remaining <= HURRY_SECONDS ? 'warning' : 'info'}>
        {holdMessage(remaining)}
      </Notice>
      {remaining > 0 ? (
        <p className="text-small font-medium">
          Time left to confirm{' '}
          <span role="timer" className="text-display tabular-nums">
            {formatCountdown(remaining)}
          </span>
        </p>
      ) : (
        expiredAction
      )}
    </div>
  );
}
