import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import {
  bookingKeys,
  createBooking,
  type Booking,
  type NewBooking,
} from '../api/bookings';
import { describeBookingError } from '../model/messages';

type BookButtonProps = NewBooking & {
  onBooked: (booking: Booking) => void;
  onUnknownOutcome: () => void;
};

export function BookButton({
  eventId,
  seatIds,
  onBooked,
  onUnknownOutcome,
}: BookButtonProps) {
  const client = useQueryClient();
  const sent = useRef(false);
  const booking = useMutation({
    mutationFn: createBooking,
    onSuccess: (created) => {
      client.setQueryData(bookingKeys.detail(created.id), created);
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      onBooked(created);
    },
    onError: (error) => {
      if (isOutcomeUnknown(error)) {
        void client.invalidateQueries({ queryKey: bookingKeys.lists });
        onUnknownOutcome();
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
  const busy = booking.isPending || booking.isSuccess;
  const aboutTheseSeats = booking.variables?.seatIds.join() === seatIds.join();

  return (
    <div className="flex flex-col items-start gap-2">
      {booking.error && aboutTheseSeats && !isOutcomeUnknown(booking.error) && (
        <ErrorState
          error={booking.error}
          message={describeBookingError(booking.error)}
        />
      )}
      <Button disabled={busy} onClick={book}>
        {busy
          ? 'Booking…'
          : `Book ${seatIds.length} ${seatIds.length === 1 ? 'seat' : 'seats'}`}
      </Button>
    </div>
  );
}
