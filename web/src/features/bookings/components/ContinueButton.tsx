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
  onBooked: (booking: Booking) => void;
};

type Lookup = 'idle' | 'checking' | 'nothing' | 'failed';

export function ContinueButton({
  eventId,
  seatIds,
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
    try {
      const page = await listBookings(0);
      const made = bookingCreatedSince(page.data, eventId, startedAt.current);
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
            message="We could not reach the booking service and found no booking for these seats."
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
      <Button disabled={busy || lookup === 'failed'} onClick={book}>
        {busy ? 'Booking…' : 'Continue'}
      </Button>
    </div>
  );
}
