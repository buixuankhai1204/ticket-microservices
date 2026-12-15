import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { TextField } from '@/shared/ui/TextField';
import { useToast } from '@/shared/ui/toast';
import { adminEventsKey, cancelEvent } from '../api/events';

const MAX_REASON_LENGTH = 500;

interface OpenBookings {
  data?: { pending: number; held: number; confirmed: number };
  pending: boolean;
}

function describeImpact({ data, pending }: OpenBookings): string {
  if (pending) {
    return 'Counting the bookings…';
  }
  if (!data) {
    return 'The booking counts could not be loaded. Every open booking for this event will still be cancelled.';
  }
  const total = data.confirmed + data.held + data.pending;
  return `${data.confirmed} confirmed, ${data.held} held and ${data.pending} pending ${total === 1 ? 'booking' : 'bookings'} will be cancelled. Seats are released, and stars and add-on orders are returned.`;
}

interface CancelEventDialogProps {
  eventId: string;
  eventName: string;
  allowed: boolean;
  bookings: OpenBookings;
  onAsk: () => void;
  onChanged: () => void;
}

export function CancelEventDialog({
  eventId,
  eventName,
  allowed,
  bookings,
  onAsk,
  onChanged,
}: CancelEventDialogProps) {
  const client = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const [typedName, setTypedName] = useState('');
  const cancel = useMutation({
    mutationFn: () => cancelEvent(eventId, reason.trim()),
    onSuccess: () => toast('Event cancelled.'),
    onSettled: async () => {
      onChanged();
      await client.invalidateQueries({ queryKey: adminEventsKey });
      setAsking(false);
    },
  });
  const ready =
    !bookings.pending &&
    reason.trim() !== '' &&
    typedName.trim() === eventName.trim();

  const ask = () => {
    cancel.reset();
    setReason('');
    setTypedName('');
    setAsking(true);
    onAsk();
  };

  return (
    <div className="flex flex-col items-start gap-2">
      {cancel.error &&
        (hasStatus(cancel.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={cancel.error}
            message={
              isOutcomeUnknown(cancel.error)
                ? 'We could not confirm the cancellation. Check the status before you try again.'
                : undefined
            }
          />
        ))}
      {allowed && (
        <Button variant="danger" onClick={ask}>
          Cancel event
        </Button>
      )}
      <ConfirmDialog
        open={asking}
        title="Cancel this event?"
        description={`${describeImpact(bookings)} This cannot be undone.`}
        confirmLabel={
          cancel.isPending ? 'Cancelling…' : 'Yes, cancel the event'
        }
        dismissLabel="Keep the event"
        busy={cancel.isPending}
        confirmDisabled={!ready}
        onConfirm={() => cancel.mutate()}
        onDismiss={() => setAsking(false)}
      >
        <div className="mt-4 flex flex-col gap-3">
          <TextAreaField
            label="Reason"
            hint="This is public. Buyers see it on the event page."
            maxLength={MAX_REASON_LENGTH}
            value={reason}
            onChange={(change) => setReason(change.target.value)}
            required
          />
          <TextField
            label="Event name"
            hint={`Type "${eventName}" to confirm.`}
            autoComplete="off"
            value={typedName}
            onChange={(change) => setTypedName(change.target.value)}
            required
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}
