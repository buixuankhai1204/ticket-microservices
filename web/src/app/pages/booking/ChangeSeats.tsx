import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  bookingKeys,
  cancelBooking,
  type Booking,
} from '@/features/bookings/api/bookings';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { rememberSeatChoice } from '@/shared/session/savedChoices';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';

interface ChangeSeatsProps {
  booking: Booking;
  onReleased: (booking: Booking) => void;
}

export function ChangeSeats({ booking, onReleased }: ChangeSeatsProps) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const release = useMutation({
    mutationFn: cancelBooking,
    onMutate: (bookingId) =>
      client.cancelQueries({ queryKey: bookingKeys.detail(bookingId) }),
    onSuccess: (cancelled) => {
      client.setQueryData(bookingKeys.detail(cancelled.id), cancelled);
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      onReleased(cancelled);
      rememberSeatChoice(booking.event_id, booking.seat_ids);
      void navigate(`/events/${encodeURIComponent(booking.event_id)}/book`, {
        state: { released: booking.seat_ids },
      });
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
