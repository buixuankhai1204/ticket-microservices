import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { listPayments, paymentKeys } from './payments';

export const WAIT_FOR_PAYABLE_MS = 10_000;
const POLL_MS = 1_000;

export function usePaymentAttempts(bookingId: string) {
  const [round, setRound] = useState(0);
  const [timedOutRound, setTimedOutRound] = useState<number | null>(null);
  const timedOut = timedOutRound === round;

  const query = useQuery({
    queryKey: paymentKeys.forBooking(bookingId),
    queryFn: ({ signal }) => listPayments(bookingId, signal),
    refetchInterval: ({ state }) =>
      state.data && state.data.data.length > 0
        ? false
        : timedOut
          ? false
          : POLL_MS,
  });

  const attempts = query.data?.data ?? [];
  const waiting = query.isSuccess && attempts.length === 0 && !timedOut;

  useEffect(() => {
    if (!waiting) {
      return;
    }
    const timer = setTimeout(
      () => setTimedOutRound(round),
      WAIT_FOR_PAYABLE_MS,
    );
    return () => clearTimeout(timer);
  }, [waiting, round]);

  return {
    ...query,
    attempts,
    waiting: query.isPending || waiting,
    timedOut: query.isSuccess && attempts.length === 0 && timedOut,
    waitAgain: () => {
      setRound((current) => current + 1);
      void query.refetch();
    },
  };
}
