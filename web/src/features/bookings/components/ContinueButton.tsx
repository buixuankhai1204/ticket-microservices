import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import {
  bookingKeys,
  createBooking,
  listBookings,
  type Booking,
  type NewBooking,
} from '../api/bookings';
import { describeBookingError } from '../model/messages';
import { bookingCreatedSince, isCreateOutcomeUnknown } from '../model/resume';

type ContinueButtonProps = NewBooking & {
  waiting?: boolean;
  onBooked: (booking: Booking) => void;
};

export const RECHECK_DELAY_MS = 2_000;

type Lookup = 'idle' | 'checking' | 'nothing' | 'failed';

export function ContinueButton({
  eventId,
  seatIds,
  waiting = false,
  onBooked,
}: ContinueButtonProps) {
  const client = useQueryClient();
  const sent = useRef(false);
  const startedAt = useRef(0);
  const [lookup, setLookup] = useState<Lookup>('idle');

  const opened = (booking: Booking) => {
    client.setQueryData(bookingKeys.detail(booking.id), booking);
    void client.invalidateQueries({ queryKey: bookingKeys.lists });
    onBooked(booking);
  };

  const checkList = async () => {
    setLookup('checking');
    const find = async () =>
      bookingCreatedSince(
        (await listBookings(0)).data,
        eventId,
        seatIds,
        startedAt.current,
      );
    try {
      let made = await find();
      if (!made) {
        await new Promise((resolve) => setTimeout(resolve, RECHECK_DELAY_MS));
        made = await find();
      }
      if (made) {
        opened(made);
        return;
      }
      sent.current = false;
      setLookup('nothing');
    } catch {
      setLookup('failed');
    }
  };

  const booking = useMutation({
    mutationFn: createBooking,
    onMutate: () => {
      startedAt.current = Date.now();
      setLookup('idle');
    },
    onSuccess: opened,
    onError: (error) => {
      if (isCreateOutcomeUnknown(error)) {
        void checkList();
      } else {
        sent.current = false;
      }
    },
  });

  const book = () => {
    if (!sent.current) {
      sent.current = true;
      booking.mutate({ eventId, seatIds });
    }
  };
  const busy = booking.isPending || booking.isSuccess || lookup === 'checking';
  const aboutTheseSeats = booking.variables?.seatIds.join() === seatIds.join();
  const refused =
    booking.error &&
    aboutTheseSeats &&
    !isCreateOutcomeUnknown(booking.error) &&
    lookup === 'idle';

  return (
    <div className="flex flex-col items-start gap-2">
      {refused && (
        <>
          <ErrorState
            error={booking.error}
            message={describeBookingError(booking.error)}
          />
          <Button variant="secondary" onClick={book}>
            Retry
          </Button>
        </>
      )}
      {lookup === 'checking' && (
        <Notice>Checking whether your booking went through…</Notice>
      )}
      {lookup === 'nothing' && aboutTheseSeats && (
        <>
          <ErrorState
            error={booking.error}
            message="We could not reach the booking service and found no booking for these seats yet. The first request may still complete, so check My tickets before you retry."
          />
          <Button variant="secondary" onClick={book}>
            Retry
          </Button>
        </>
      )}
      {lookup === 'failed' && (
        <>
          <ErrorState
            error={booking.error}
            message="We could not check whether your booking went through."
          />
          <Button variant="secondary" onClick={() => void checkList()}>
            Check again
          </Button>
        </>
      )}
      <Button disabled={waiting || busy || lookup === 'failed'} onClick={book}>
        {busy ? 'Booking…' : 'Continue'}
      </Button>
    </div>
  );
}
