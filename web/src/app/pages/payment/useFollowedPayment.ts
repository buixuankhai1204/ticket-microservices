import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { bookingKeys, getBooking } from '@/features/bookings/api/bookings';
import { getPayment, paymentKeys } from '@/features/payments/api/payments';

const FOLLOW_FOR_MS = 60_000;
const POLL_MS = 1_500;

export function useFollowedPayment(bookingId: string, paymentId: string) {
  const [round, setRound] = useState(0);
  const [stoppedRound, setStoppedRound] = useState<number | null>(null);
  const stopped = stoppedRound === round;

  const payment = useQuery({
    queryKey: paymentKeys.detail(paymentId),
    queryFn: ({ signal }) => getPayment(paymentId, signal),
    refetchInterval: ({ state }) =>
      stopped ||
      (state.data &&
        !['payable', 'pending', 'succeeded'].includes(state.data.status))
        ? false
        : POLL_MS,
  });

  const booking = useQuery({
    queryKey: bookingKeys.detail(bookingId),
    queryFn: ({ signal }) => getBooking(bookingId, signal),
    refetchInterval: ({ state }) =>
      stopped ||
      (state.data &&
        state.data.status !== 'held' &&
        state.data.status !== 'pending')
        ? false
        : POLL_MS,
  });

  const settled =
    booking.data?.status === 'confirmed' ||
    booking.data?.status === 'cancelled' ||
    (payment.data !== undefined &&
      !['payable', 'pending', 'succeeded'].includes(payment.data.status));

  useEffect(() => {
    if (settled || !payment.isSuccess || !booking.isSuccess) {
      return;
    }
    const timer = setTimeout(() => setStoppedRound(round), FOLLOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [settled, payment.isSuccess, booking.isSuccess, round]);

  return {
    payment,
    booking,
    stoppedFollowing: !settled && stopped,
    followAgain: () => {
      setRound((current) => current + 1);
      void payment.refetch();
      void booking.refetch();
    },
  };
}
