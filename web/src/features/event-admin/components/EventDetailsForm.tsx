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
import { Notice } from '@/shared/ui/Notice';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { TextField } from '@/shared/ui/TextField';
import { useToast } from '@/shared/ui/toast';
import {
  adminEventsKey,
  fetchLatestAdminEvent,
  storeAdminEvent,
  updateEventDetails,
} from '../api/events';
import {
  applyEdits,
  detailsValues,
  emailsTicketHolders,
  eventDetailsSchema,
  type EventDetailsRequest,
} from '../model/details';
import type { AdminEventDetail } from '../model/event';

interface Edit {
  base: AdminEventDetail;
  typed: EventDetailsRequest;
}

interface PendingSave extends Edit {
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
  const [loaded, setLoaded] = useState(event);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(eventDetailsSchema(loaded)),
    defaultValues: detailsValues(loaded),
  });
  const locked = ended || event.status === 'cancelled';
  const unsaved = useCallback(() => isDirty && !locked, [isDirty, locked]);
  const check = useMutation({
    mutationFn: async (edit: Edit & { confirmed?: PendingSave }) => {
      const latest = await fetchLatestAdminEvent(client, event.id);
      return { latest, request: applyEdits(edit.base, latest, edit.typed) };
    },
    onSuccess: ({ latest, request }, { base, typed, confirmed }) => {
      if (!request) {
        setPending(null);
        setLoaded(latest);
        return;
      }
      const emails = emailsTicketHolders(latest, request);
      if (confirmed?.emails === emails) {
        save.mutate(request);
      } else {
        setPending({ base, typed, emails });
      }
    },
    onError: () => setPending(null),
  });
  const save = useMutation({
    mutationFn: (request: EventDetailsRequest) =>
      updateEventDetails(event.id, request),
    onSuccess: (saved) => {
      storeAdminEvent(client, saved);
      setLoaded(saved);
      toast('Changes saved.');
    },
    onSettled: async () => {
      onChanged();
      await client.invalidateQueries({ queryKey: adminEventsKey });
      setPending(null);
    },
  });

  if ((locked || !isDirty) && loaded !== event) {
    setLoaded(event);
  }

  useEffect(() => {
    reset(detailsValues(loaded));
  }, [loaded, reset]);

  useEffect(() => {
    if (locked) {
      reset();
    }
  }, [locked, reset]);

  const ask = (typed: EventDetailsRequest) => {
    if (!check.isPending) {
      save.reset();
      check.mutate({ base: loaded, typed });
    }
  };
  const timeZone = `Your time zone: ${deviceTimeZone()}.`;

  return (
    <form
      noValidate
      className="flex max-w-lg flex-col gap-4"
      onSubmit={(submitted) => void handleSubmit(ask)(submitted)}
    >
      {locked && (
        <p className="text-small">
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
      {check.data?.request === null && (
        <Notice tone="warning">
          Someone else changed this event while you were editing it. Nothing was
          saved, and the form now shows the latest details.
        </Notice>
      )}
      {check.error &&
        (hasStatus(check.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={check.error}
            message="We could not check the latest version of the event, so nothing was saved. Try again."
          />
        ))}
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
          {check.isPending ? 'Checking…' : 'Save changes'}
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
        confirmLabel={
          save.isPending
            ? 'Saving…'
            : check.isPending
              ? 'Checking…'
              : 'Yes, save changes'
        }
        dismissLabel="Not now"
        busy={check.isPending || save.isPending}
        onConfirm={() =>
          pending && check.mutate({ ...pending, confirmed: pending })
        }
        onDismiss={() => setPending(null)}
      />
      <LeaveGuard unsaved={unsaved} />
    </form>
  );
}
