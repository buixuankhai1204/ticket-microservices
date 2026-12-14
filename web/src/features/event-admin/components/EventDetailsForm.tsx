import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { deviceTimeZone } from '@/shared/lib/dates';
import { Button } from '@/shared/ui/Button';
import { ConfirmDialog } from '@/shared/ui/ConfirmDialog';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LeaveGuard } from '@/shared/ui/LeaveGuard';
import { NoAccess } from '@/shared/ui/NoAccess';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { TextField } from '@/shared/ui/TextField';
import { useToast } from '@/shared/ui/toast';
import { adminEventsKey, updateEventDetails } from '../api/events';
import {
  detailsValues,
  emailsTicketHolders,
  eventDetailsSchema,
  type EventDetailsRequest,
} from '../model/details';
import type { AdminEventDetail } from '../model/event';

interface PendingSave {
  request: EventDetailsRequest;
  emails: boolean;
}

interface EventDetailsFormProps {
  event: AdminEventDetail;
  ended: boolean;
  onChanged: () => void;
}

export function EventDetailsForm({
  event,
  ended,
  onChanged,
}: EventDetailsFormProps) {
  const client = useQueryClient();
  const toast = useToast();
  const [pending, setPending] = useState<PendingSave | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(eventDetailsSchema(event)),
    values: detailsValues(event),
    resetOptions: { keepDirtyValues: true },
  });
  const locked = ended || event.status === 'cancelled';
  const unsaved = useCallback(() => isDirty && !locked, [isDirty, locked]);
  const save = useMutation({
    mutationFn: (request: EventDetailsRequest) =>
      updateEventDetails(event.id, request),
    onSuccess: (saved) => {
      reset(detailsValues(saved), { keepDirtyValues: false });
      toast('Changes saved.');
    },
    onSettled: async () => {
      onChanged();
      await client.invalidateQueries({ queryKey: adminEventsKey });
      setPending(null);
    },
  });

  useEffect(() => {
    if (locked) {
      reset(undefined, { keepDirtyValues: false });
    }
  }, [locked, reset]);

  const ask = (request: EventDetailsRequest) =>
    setPending({ request, emails: emailsTicketHolders(event, request) });
  const timeZone = `Your time zone: ${deviceTimeZone()}.`;

  return (
    <form
      noValidate
      className="flex max-w-lg flex-col gap-4"
      onSubmit={(submitted) => void handleSubmit(ask)(submitted)}
    >
      {locked && (
        <p className="text-sm">
          The details of a cancelled or ended event cannot be changed.
        </p>
      )}
      <TextField
        label="Name"
        error={errors.name?.message}
        readOnly={locked}
        required
        {...register('name')}
      />
      <TextField
        label="Venue"
        error={errors.venue?.message}
        readOnly={locked}
        required
        {...register('venue')}
      />
      <TextAreaField
        label="Description"
        error={errors.description?.message}
        readOnly={locked}
        {...register('description')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="Starts"
          type="datetime-local"
          hint={timeZone}
          error={errors.startsAt?.message}
          readOnly={locked}
          required
          {...register('startsAt')}
        />
        <TextField
          label="Ends"
          type="datetime-local"
          hint={timeZone}
          error={errors.endsAt?.message}
          readOnly={locked}
          required
          {...register('endsAt')}
        />
      </div>
      {save.error &&
        (hasStatus(save.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={save.error}
            message={
              isOutcomeUnknown(save.error)
                ? 'We could not confirm whether the changes were saved. Check the event before you try again.'
                : undefined
            }
          />
        ))}
      {!locked && (
        <Button type="submit" className="self-start">
          Save changes
        </Button>
      )}
      <ConfirmDialog
        open={pending !== null}
        title="Save these changes?"
        description={
          <>
            {event.status === 'draft'
              ? 'Buyers cannot see a draft yet.'
              : 'Buyers will see the new details.'}
            {pending?.emails &&
              ' Ticket holders with confirmed bookings will be emailed the new dates.'}
          </>
        }
        confirmLabel={save.isPending ? 'Saving…' : 'Yes, save changes'}
        dismissLabel="Not now"
        busy={save.isPending}
        onConfirm={() => pending && save.mutate(pending.request)}
        onDismiss={() => setPending(null)}
      />
      <LeaveGuard unsaved={unsaved} />
    </form>
  );
}
