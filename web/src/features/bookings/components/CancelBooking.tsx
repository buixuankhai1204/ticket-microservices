import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { useToast } from '@/shared/ui/toast';
import { bookingKeys, cancelBooking, type Booking } from '../api/bookings';

interface CancelBookingProps {
  booking: Booking;
  onCancelled?: (booking: Booking) => void;
}

export function CancelBooking({ booking, onCancelled }: CancelBookingProps) {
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
    onSettled: () => setAsking(false),
  });

  if (booking.status === 'cancelled') {
    return null;
  }

  return (
    <div className="flex flex-col items-start gap-2">
      {cancel.error && <ErrorState error={cancel.error} />}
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
