import { useMutation, useQueryClient } from '@tanstack/react-query';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { bookingKeys, confirmBooking, type Booking } from '../api/bookings';
import { formatCountdown, holdDeadline } from '../model/hold';
import { describeConfirmError } from '../model/messages';
import { useCountdown } from '../model/useCountdown';

const HURRY_SECONDS = 60;

interface HeldBookingProps {
  booking: Booking;
  receivedAt: number;
  onConfirmed?: (booking: Booking) => void;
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

export function HeldBooking({
  booking,
  receivedAt,
  onConfirmed,
}: HeldBookingProps) {
  const client = useQueryClient();
  const remaining = useCountdown(holdDeadline(booking, receivedAt));
  const confirm = useMutation({
    mutationFn: confirmBooking,
    onMutate: (bookingId) =>
      client.cancelQueries({ queryKey: bookingKeys.detail(bookingId) }),
    onSuccess: (confirmed) => {
      client.setQueryData(bookingKeys.detail(confirmed.id), confirmed);
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      onConfirmed?.(confirmed);
    },
    onError: (_, bookingId) => {
      void client.invalidateQueries({
        queryKey: bookingKeys.detail(bookingId),
      });
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
    },
  });
  const expired = remaining === 0;
  const discountPending = booking.discount?.status === 'pending';

  return (
    <div className="flex flex-col items-start gap-3">
      <Notice tone={remaining <= HURRY_SECONDS ? 'warning' : 'info'}>
        {holdMessage(remaining)}
      </Notice>
      {!expired && (
        <p className="text-sm font-medium">
          Time left to confirm{' '}
          <span role="timer" className="text-3xl font-bold tabular-nums">
            {formatCountdown(remaining)}
          </span>
        </p>
      )}
      {confirm.error && (
        <ErrorState
          error={confirm.error}
          message={
            isOutcomeUnknown(confirm.error) || hasStatus(confirm.error, 409)
              ? describeConfirmError(confirm.error)
              : undefined
          }
        />
      )}
      <Button
        disabled={expired || confirm.isPending || discountPending}
        onClick={() => confirm.mutate(booking.id)}
      >
        {confirm.isPending ? 'Confirming…' : 'Confirm booking'}
      </Button>
      {discountPending && !expired && (
        <p className="text-sm text-slate-700">
          Confirm opens once your stars are applied.
        </p>
      )}
    </div>
  );
}
