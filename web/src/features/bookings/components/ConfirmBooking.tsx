import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import {
  bookingKeys,
  confirmBooking,
  getBooking,
  type Booking,
} from '../api/bookings';
import { holdDeadline } from '../model/hold';
import { describeConfirmError } from '../model/messages';
import { useCountdown } from '../model/useCountdown';

interface ConfirmBookingProps {
  booking: Booking;
  receivedAt: number;
  onStatusChange?: (booking: Booking) => void;
}

type Reading = 'idle' | 'reading' | 'unchanged' | 'failed';

export function ConfirmBooking({
  booking,
  receivedAt,
  onStatusChange,
}: ConfirmBookingProps) {
  const client = useQueryClient();
  const sent = useRef(false);
  const remaining = useCountdown(holdDeadline(booking, receivedAt));
  const [reading, setReading] = useState<Reading>('idle');

  const settle = (current: Booking) => {
    client.setQueryData(bookingKeys.detail(current.id), current);
    void client.invalidateQueries({ queryKey: bookingKeys.lists });
    if (current.status !== 'held') {
      onStatusChange?.(current);
    }
  };

  const readBooking = async () => {
    setReading('reading');
    try {
      const current = await getBooking(booking.id);
      settle(current);
      if (current.status === 'held') {
        setReading('unchanged');
        sent.current = false;
      } else {
        setReading('idle');
      }
    } catch {
      setReading('failed');
      sent.current = false;
    }
  };

  const confirm = useMutation({
    mutationFn: confirmBooking,
    onMutate: (bookingId) => {
      setReading('idle');
      return client.cancelQueries({ queryKey: bookingKeys.detail(bookingId) });
    },
    onSuccess: (confirmed) => {
      settle(confirmed);
    },
    onError: (error, bookingId) => {
      void client.invalidateQueries({
        queryKey: bookingKeys.detail(bookingId),
      });
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      if (isOutcomeUnknown(error)) {
        void readBooking();
      } else {
        sent.current = false;
      }
    },
  });

  const expired = remaining === 0;
  const discountPending = booking.discount?.status === 'pending';
  const busy = confirm.isPending || reading === 'reading';
  const send = () => {
    if (sent.current) {
      return;
    }
    sent.current = true;
    if (reading === 'failed') {
      void readBooking();
    } else {
      confirm.mutate(booking.id);
    }
  };

  let label = 'Confirm booking';
  if (confirm.isPending) {
    label = 'Confirming…';
  } else if (reading === 'reading') {
    label = 'Checking your booking…';
  } else if (reading === 'failed') {
    label = 'Check again';
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {confirm.error && !isOutcomeUnknown(confirm.error) && (
        <ErrorState
          error={confirm.error}
          message={
            hasStatus(confirm.error, 409)
              ? describeConfirmError(confirm.error)
              : undefined
          }
        />
      )}
      {reading === 'unchanged' && (
        <Notice tone="warning">
          The confirmation did not go through. Your seats are still held, so you
          can confirm again.
        </Notice>
      )}
      {reading === 'failed' && (
        <ErrorState
          error={confirm.error}
          message="We could not tell whether the booking was confirmed. Check again before you confirm a second time."
        />
      )}
      <Button disabled={expired || busy || discountPending} onClick={send}>
        {label}
      </Button>
      {discountPending && !expired && (
        <p className="text-small text-ink-muted">
          Confirm opens once your stars are applied.
        </p>
      )}
    </div>
  );
}
