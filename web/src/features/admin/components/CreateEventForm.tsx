import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useCallback, useRef, useState, type ChangeEvent } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { isOutcomeUnknown } from '@/shared/api/errors';
import { deviceTimeZone } from '@/shared/lib/dates';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Button } from '@/shared/ui/Button';
import { LeaveGuard } from '@/shared/ui/LeaveGuard';
import { SelectField } from '@/shared/ui/SelectField';
import { TextAreaField } from '@/shared/ui/TextAreaField';
import { TextField } from '@/shared/ui/TextField';
import { createEvent, type CreatedEvent } from '../api/events';
import {
  eventFormSchema,
  type EventFormValues,
  type NewEventRequest,
} from '../model/eventForm';
import { countSeats } from '../model/seatCount';
import { AdminError } from './AdminError';

const newSection = { name: '', rows: '', seatsPerRow: '', price: '' };
const newException = {
  section: '',
  row: '',
  number: '',
  change: 'remove' as const,
  price: '',
};

const empty: EventFormValues = {
  name: '',
  venue: '',
  description: '',
  startsAt: '',
  endsAt: '',
  sections: [newSection],
  exceptions: [],
};

export function CreateEventForm({
  onCreated,
  onUnknownOutcome,
}: {
  onCreated: (created: CreatedEvent) => void;
  onUnknownOutcome?: () => void;
}) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isDirty },
  } = useForm({
    resolver: zodResolver(eventFormSchema),
    defaultValues: empty,
  });
  const sections = useFieldArray({ control, name: 'sections' });
  const exceptions = useFieldArray({ control, name: 'exceptions' });
  const [sectionValues, exceptionValues] = useWatch({
    control,
    name: ['sections', 'exceptions'],
  });
  const sending = useRef(false);
  const saved = useRef(false);
  const [followers, setFollowers] = useState<number[]>([]);
  const unsaved = useCallback(() => isDirty && !saved.current, [isDirty]);
  const create = useMutation({
    mutationFn: createEvent,
    onSuccess: (created) => {
      saved.current = true;
      onCreated(created);
    },
    onError: (error) => {
      if (isOutcomeUnknown(error)) {
        onUnknownOutcome?.();
      }
    },
    onSettled: () => {
      sending.current = false;
    },
  });

  const sectionNames = [
    ...new Set(sectionValues.map((each) => each.name.trim()).filter(Boolean)),
  ];
  const sectionsError =
    errors.sections?.root?.message ?? errors.sections?.message;
  const busy = create.isPending || create.isSuccess;

  const followSection = (index: number) => {
    const name = sectionValues[index]?.name.trim();
    setFollowers(
      exceptionValues.flatMap((each, position) =>
        name && each.section === name ? [position] : [],
      ),
    );
  };
  const renameFollowers = (name: string) => {
    followers.forEach((position) =>
      setValue(`exceptions.${position}.section`, name.trim()),
    );
  };

  const send = (event: NewEventRequest) => {
    if (!sending.current) {
      sending.current = true;
      create.mutate(event);
    }
  };

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(submitted) => void handleSubmit(send)(submitted)}
    >
      <TextField
        label="Name"
        error={errors.name?.message}
        required
        {...register('name')}
      />
      <TextField
        label="Venue"
        error={errors.venue?.message}
        required
        {...register('venue')}
      />
      <TextAreaField
        label="Description"
        error={errors.description?.message}
        {...register('description')}
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField
          label="Starts"
          type="datetime-local"
          hint={`Your time zone: ${deviceTimeZone()}.`}
          error={errors.startsAt?.message}
          required
          {...register('startsAt')}
        />
        <TextField
          label="Ends"
          type="datetime-local"
          hint={`Your time zone: ${deviceTimeZone()}.`}
          error={errors.endsAt?.message}
          required
          {...register('endsAt')}
        />
      </div>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 font-semibold">Sections</legend>
        {sections.fields.map((field, index) => (
          <fieldset
            key={field.id}
            className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-5"
          >
            <legend className="sr-only">Section {index + 1}</legend>
            <TextField
              label="Section name"
              error={errors.sections?.[index]?.name?.message}
              required
              {...register(`sections.${index}.name`, {
                onChange: (typed: ChangeEvent<HTMLInputElement>) =>
                  renameFollowers(typed.target.value),
              })}
              onFocus={() => followSection(index)}
            />
            <TextField
              label="Rows"
              inputMode="numeric"
              error={errors.sections?.[index]?.rows?.message}
              required
              {...register(`sections.${index}.rows`)}
            />
            <TextField
              label="Seats per row"
              inputMode="numeric"
              error={errors.sections?.[index]?.seatsPerRow?.message}
              required
              {...register(`sections.${index}.seatsPerRow`)}
            />
            <TextField
              label={`Price (${SEAT_CURRENCY})`}
              inputMode="decimal"
              error={errors.sections?.[index]?.price?.message}
              required
              {...register(`sections.${index}.price`)}
            />
            <Button
              variant="ghost"
              className="sm:mt-6"
              disabled={sections.fields.length === 1}
              onClick={() => sections.remove(index)}
            >
              Remove section
            </Button>
          </fieldset>
        ))}
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => sections.append(newSection)}
        >
          Add section
        </Button>
      </fieldset>

      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="mb-2 font-semibold">Single-seat changes</legend>
        {exceptions.fields.map((field, index) => (
          <fieldset
            key={field.id}
            className="grid min-w-0 grid-cols-1 items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-6"
          >
            <legend className="sr-only">Seat change {index + 1}</legend>
            <SelectField
              label="Section"
              error={errors.exceptions?.[index]?.section?.message}
              options={[
                { value: '', label: 'Choose' },
                ...sectionNames.map((name) => ({ value: name, label: name })),
              ]}
              required
              {...register(`exceptions.${index}.section`)}
              value={exceptionValues[index]?.section ?? ''}
            />
            <TextField
              label="Row"
              inputMode="numeric"
              error={errors.exceptions?.[index]?.row?.message}
              required
              {...register(`exceptions.${index}.row`)}
            />
            <TextField
              label="Seat"
              inputMode="numeric"
              error={errors.exceptions?.[index]?.number?.message}
              required
              {...register(`exceptions.${index}.number`)}
            />
            <SelectField
              label="Change"
              options={[
                { value: 'remove', label: 'Remove seat' },
                { value: 'price', label: 'Set price' },
              ]}
              {...register(`exceptions.${index}.change`)}
            />
            <TextField
              label={`New price (${SEAT_CURRENCY})`}
              inputMode="decimal"
              disabled={exceptionValues[index]?.change !== 'price'}
              required={exceptionValues[index]?.change === 'price'}
              error={errors.exceptions?.[index]?.price?.message}
              {...register(`exceptions.${index}.price`)}
            />
            <Button
              variant="ghost"
              className="sm:mt-6"
              onClick={() => exceptions.remove(index)}
            >
              Remove change
            </Button>
          </fieldset>
        ))}
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => exceptions.append(newException)}
        >
          Add seat change
        </Button>
      </fieldset>

      <p className="font-semibold">
        Seats:{' '}
        <output>
          {countSeats(sectionValues, exceptionValues).toLocaleString('en')}
        </output>
      </p>
      {sectionsError && (
        <p role="alert" className="text-sm text-red-700">
          {sectionsError}
        </p>
      )}
      {create.error && (
        <AdminError
          error={create.error}
          message={
            isOutcomeUnknown(create.error)
              ? 'We could not confirm whether the event was created. Check the event list before you try again.'
              : undefined
          }
        />
      )}
      <Button type="submit" className="self-start" disabled={busy}>
        {busy ? 'Creating…' : 'Create event'}
      </Button>
      <LeaveGuard unsaved={unsaved} />
    </form>
  );
}
