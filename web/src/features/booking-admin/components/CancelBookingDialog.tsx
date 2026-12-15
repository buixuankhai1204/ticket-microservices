import { useState } from 'react';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { useToast } from '@/shared/ui/toast';
import { useCancelBooking } from '../api/cancelBooking';

const MAX_NOTE_LENGTH = 500;

function failureMessage(error: unknown): string | undefined {
  if (hasStatus(error, 409)) {
    return 'This booking is already cancelled.';
  }
  return isOutcomeUnknown(error)
    ? 'We could not confirm the cancellation. Check the booking before you try again.'
    : undefined;
}

interface CancelBookingDialogProps {
  bookingId: string;
  allowed: boolean;
}

export function CancelBookingDialog({
  bookingId,
  allowed,
}: CancelBookingDialogProps) {
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState('');
  const cancel = useCancelBooking(bookingId);

  const ask = () => {
    cancel.reset();
    setNote('');
    setAsking(true);
  };

  return (
    <div className="flex flex-col items-start gap-2">
      {cancel.error &&
        (hasStatus(cancel.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={cancel.error}
            message={failureMessage(cancel.error)}
          />
        ))}
      {allowed && (
        <Button variant="danger" onClick={ask}>
          Cancel booking
        </Button>
      )}
      <ConfirmDialog
        open={asking}
        title="Cancel this booking?"
        description="The customer's seats are released, and stars and add-on orders are returned. This cannot be undone."
        confirmLabel={
          cancel.isPending ? 'Cancelling…' : 'Yes, cancel the booking'
        }
        dismissLabel="Keep the booking"
        busy={cancel.isPending}
        confirmDisabled={note.trim() === ''}
        onConfirm={() =>
          cancel.mutate(note.trim(), {
            onSuccess: () => toast('Booking cancelled.'),
            onSettled: () => setAsking(false),
          })
        }
        onDismiss={() => setAsking(false)}
      >
        <div className="mt-4">
          <TextAreaField
            label="Note"
            hint="Kept on the booking. Only admins see it."
            maxLength={MAX_NOTE_LENGTH}
            value={note}
            onChange={(change) => setNote(change.target.value)}
            required
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
