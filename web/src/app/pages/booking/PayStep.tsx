import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bookingKeys,
  checkoutBooking,
  type Booking,
} from '@/features/bookings/api/bookings';
import { holdDeadline } from '@/features/bookings/model/hold';
import { describeCheckoutError } from '@/features/bookings/model/messages';
import { useCountdown } from '@/features/bookings/model/useCountdown';
import { PaymentMethods } from '@/features/payments/components/PaymentMethods';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';

const FOLLOW_PAID_MS = 1_500;

interface PayStepProps {
  booking: Booking;
  receivedAt: number;
}

export function PayStep({ booking, receivedAt }: PayStepProps) {
  const client = useQueryClient();
  const sent = useRef(false);
  const [started, setStarted] = useState(false);
  const [paid, setPaid] = useState(false);
  const expired = useCountdown(holdDeadline(booking, receivedAt)) === 0;
  const discountPending = booking.discount?.status === 'pending';

  const checkout = useMutation({
    mutationFn: checkoutBooking,
    onSuccess: (current) => {
      client.setQueryData(bookingKeys.detail(current.id), current);
      setStarted(true);
    },
    onSettled: () => {
      sent.current = false;
    },
  });

  const onPaid = useCallback(() => setPaid(true), []);

  useEffect(() => {
    if (!paid) {
      return;
    }
    const timer = setInterval(
      () =>
        void client.invalidateQueries({
          queryKey: bookingKeys.detail(booking.id),
        }),
      FOLLOW_PAID_MS,
    );
    return () => clearInterval(timer);
  }, [paid, client, booking.id]);

  const begin = () => {
    if (sent.current) {
      return;
    }
    sent.current = true;
    checkout.mutate(booking.id);
  };

  if (started) {
    return (
      <PaymentMethods
        bookingId={booking.id}
        holdExpired={expired}
        onPaid={onPaid}
      />
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {checkout.error && (
        <ErrorState
          error={checkout.error}
          message={describeCheckoutError(checkout.error)}
        />
      )}
      <Button
        disabled={expired || checkout.isPending || discountPending}
        onClick={begin}
      >
        {checkout.isPending
          ? 'Starting payment…'
          : booking.total_minor == null
            ? 'Pay now'
            : `Pay ${formatMoney(booking.total_minor, SEAT_CURRENCY)}`}
      </Button>
      {discountPending && !expired && (
        <p className="text-small text-ink-muted">
          Payment opens once your stars are applied.
        </p>
      )}
    </div>
  );
}
