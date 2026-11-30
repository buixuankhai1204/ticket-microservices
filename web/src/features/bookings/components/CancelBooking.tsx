import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { useToast } from '@/shared/ui/toast';
import { bookingKeys, cancelBooking, type Booking } from '../api/bookings';

interface CancelBookingProps {
  booking: Booking;
  onCancelled?: (booking: Booking) => void;
  onUnconfirmed?: (booking: Booking) => void;
}

export function CancelBooking({
  booking,
  onCancelled,
  onUnconfirmed,
}: CancelBookingProps) {
  const client = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const cancel = useMutation({
    mutationFn: cancelBooking,
    onMutate: (bookingId) =>
      client.cancelQueries({ queryKey: bookingKeys.detail(bookingId) }),
    onSuccess: (cancelled) => {
      client.setQueryData(bookingKeys.detail(cancelled.id), cancelled);
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      onCancelled?.(cancelled);
      toast('Booking cancelled.');
    },
    onError: (error, bookingId) => {
      void client.invalidateQueries({
        queryKey: bookingKeys.detail(bookingId),
      });
      void client.invalidateQueries({ queryKey: bookingKeys.lists });
      if (isOutcomeUnknown(error)) {
        onUnconfirmed?.(booking);
      }
    },
    onSettled: () => setAsking(false),
  });

  if (booking.status === 'cancelled') {
    return null;
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {cancel.error && (
        <ErrorState
          error={cancel.error}
          message={
            isOutcomeUnknown(cancel.error)
              ? 'We could not confirm whether the booking was cancelled. Check its status before you try again.'
              : undefined
          }
        />
      )}
      <Button variant="danger" onClick={() => setAsking(true)}>
        Cancel booking
      </Button>
      <ConfirmDialog
        open={asking}
        title="Cancel this booking?"
        description="Your seats are released, and any add-on orders for this booking are cancelled too. This cannot be undone."
        confirmLabel="Yes, cancel it"
        dismissLabel="Keep booking"
        busy={cancel.isPending}
        onConfirm={() => cancel.mutate(booking.id)}
        onDismiss={() => setAsking(false)}
      />
    </div>
  );
}
