import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  bookingKeys,
  cancelBooking,
  type Booking,
} from '@/features/bookings/api/bookings';
import { fetchSeatsByIds } from '@/features/seats/api/seats';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { rememberSeatChoice } from '@/shared/session/savedChoices';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';

const SEAT_CHECKS = 8;
const SEAT_CHECK_MS = 1_000;

async function untilSeatsAreFree(eventId: string, seatIds: string[]) {
  for (let check = 0; check < SEAT_CHECKS; check += 1) {
    const seats = await fetchSeatsByIds(eventId, seatIds).catch(() => null);
    if (seats?.every((seat) => seat.status === 'available')) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, SEAT_CHECK_MS));
  }
}

interface ChangeSeatsProps {
  booking: Booking;
  onReleased: (booking: Booking) => void;
}

export function ChangeSeats({ booking, onReleased }: ChangeSeatsProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const release = useMutation({
    mutationFn: async (bookingId: string) => {
      const cancelled = await cancelBooking(bookingId);
      await untilSeatsAreFree(booking.event_id, booking.seat_ids);
      return cancelled;
    },
    onMutate: (bookingId) =>
      client.cancelQueries({ queryKey: bookingKeys.detail(bookingId) }),
    onSuccess: (cancelled) => {
      client.setQueryData(bookingKeys.detail(cancelled.id), cancelled);
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      onReleased(cancelled);
      rememberSeatChoice(booking.event_id, booking.seat_ids);
      void navigate(`/events/${encodeURIComponent(booking.event_id)}/book`);
    },
    onError: (_, bookingId) => {
      void client.invalidateQueries({
        queryKey: bookingKeys.detail(bookingId),
      });
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
    },
    onSettled: () => setAsking(false),
  });

  return (
    <div className="flex flex-col items-start gap-2">
      {release.error && (
        <ErrorState
          error={release.error}
          message={
            isOutcomeUnknown(release.error)
              ? 'We could not tell whether your seats were released. Your hold may still be running, so check the time left before you try again.'
              : undefined
          }
        />
      )}
      <Button variant="secondary" onClick={() => setAsking(true)}>
        Change seats
      </Button>
      <ConfirmDialog
        open={asking}
        title="Change your seats?"
        description="Your hold is released and any food and drinks order for this booking is cancelled. You go back to the seat map with your seats selected."
        confirmLabel="Yes, change seats"
        dismissLabel="Keep my hold"
        busy={release.isPending}
        onConfirm={() => release.mutate(booking.id)}
        onDismiss={() => setAsking(false)}
      />
    </div>
  );
}
