import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { holdDeadline } from '../model/hold';
import { bookingKeys, getBooking, type Booking } from './bookings';

const FOLLOW_FOR_MS = 3 * 60_000;

function pollDelay(answers: number): number {
  return Math.min(1_000 * 1.5 ** answers, 5_000);
}

const DISCOUNT_POLL_MS = 1_500;

function holdPollDelay(booking: Booking, receivedAt: number): number {
  const untilExpiry = holdDeadline(booking, receivedAt) - Date.now();
  return Math.min(Math.max(untilExpiry + 1_000, 5_000), 30_000);
}

export function useFollowedBooking(
  bookingId: string,
  onStatusChange?: (booking: Booking) => void,
) {
  const client = useQueryClient();
  const [round, setRound] = useState(0);
  const [stoppedRound, setStoppedRound] = useState<number | null>(null);
  const stopped = stoppedRound === round;

  const query = useQuery({
    queryKey: bookingKeys.detail(bookingId),
    queryFn: async ({ signal, queryKey }) => {
      const booking = await getBooking(bookingId, signal);
      const before = client.getQueryData<Booking>(queryKey);
      if (before && before.status !== booking.status) {
        void client.invalidateQueries({ queryKey: bookingKeys.lists });
        onStatusChange?.(booking);
      }
      return booking;
    },
    refetchInterval: ({ state }) => {
      if (state.data?.status === 'held') {
        if (state.data.discount?.status === 'pending') {
          return DISCOUNT_POLL_MS;
        }
        return holdPollDelay(state.data, state.dataUpdatedAt);
      }
      return !stopped && state.data?.status === 'pending'
        ? pollDelay(state.dataUpdateCount)
        : false;
    },
  });

  const pending = query.data?.status === 'pending';

  useEffect(() => {
    if (!pending) {
      return;
    }
    const timer = setTimeout(() => setStoppedRound(round), FOLLOW_FOR_MS);
    return () => clearTimeout(timer);
  }, [pending, round]);

  return {
    ...query,
    stoppedFollowing: pending && stopped,
    followAgain: () => {
      setRound((current) => current + 1);
      void query.refetch();
    },
  };
}
