import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { BookingPanel } from '@/features/booking-admin/components/BookingPanel';
import { BOOKING_STATUS_LABELS } from '@/features/booking-admin/model/booking';
import { BookingStatusFilter } from '@/features/booking-admin/components/BookingStatusFilter';
import { BookingsTable } from '@/features/booking-admin/components/BookingsTable';
import { readBookingStatus } from '@/features/booking-admin/model/booking';
import { readId } from '@/features/booking-admin/model/bookingId';
import { useRecentEvents } from '@/features/events/api/events';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { Button } from '@/shared/ui/Button';
import type { FilterChip } from '@/shared/ui/FilterChips';
import { PageHeading } from '@/shared/ui/PageHeading';
import { SelectField } from '@/shared/ui/SelectField';
import { TextField } from '@/shared/ui/TextField';
import { EventPicker } from './EventPicker';

const CHECKED_IN_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'true', label: 'Checked in' },
  { value: 'false', label: 'Not checked in' },
];

function readCheckedIn(value: string | null): boolean | undefined {
  if (value === 'true') {
    return true;
  }
  return value === 'false' ? false : undefined;
}

function BookingLookup({ onFound }: { onFound: (bookingId: string) => void }) {
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const id = readId(text);
    setInvalid(!id);
    if (id) {
      onFound(id);
    }
  };

  return (
    <form
      noValidate
      onSubmit={submit}
      className="flex flex-col items-start gap-2 sm:flex-row"
    >
      <div className="w-full max-w-md">
        <TextField
          label="Booking ID"
          hint="Paste the full id."
          error={invalid ? 'Enter a full booking id.' : undefined}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(change) => setText(change.target.value)}
        />
      </div>
      <Button type="submit" className="sm:mt-6">
        Find booking
      </Button>
    </form>
  );
}

export function BookingsPage() {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam();
  const eventId = readId(params.get('event'));
  const status = readBookingStatus(params.get('status'));
  const checkedIn = readCheckedIn(params.get('checked_in'));

  const setParam = (name: string, value: string | undefined) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) {
        next.set(name, value);
      } else {
        next.delete(name);
      }
      if (name !== 'booking') {
        next.delete('offset');
      }
      return next;
    });
  const openBooking = (bookingId: string) => setParam('booking', bookingId);
  const clearFilters = () =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const name of ['event', 'status', 'checked_in', 'offset']) {
        next.delete(name);
      }
      return next;
    });
  const eventName = useRecentEvents().data?.find(
    (event) => event.id === eventId,
  )?.name;
  const chips: FilterChip[] = [];
  if (status) {
    chips.push({
      key: 'status',
      label: `Status: ${BOOKING_STATUS_LABELS[status]}`,
      onRemove: () => setParam('status', undefined),
    });
  }
  if (eventId) {
    chips.push({
      key: 'event',
      label: `Event: ${eventName ?? eventId.slice(0, 8)}`,
      onRemove: () => setParam('event', undefined),
    });
  }
  if (checkedIn !== undefined) {
    chips.push({
      key: 'checked_in',
      label: checkedIn ? 'Checked in' : 'Not checked in',
      onRemove: () => setParam('checked_in', undefined),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Bookings" />
      <BookingLookup onFound={openBooking} />
      <div className="grid gap-3 sm:grid-cols-2">
        <EventPicker
          value={eventId ?? ''}
          emptyLabel="All events"
          onChange={(value) => setParam('event', value)}
        />
        <SelectField
          label="Checked in"
          value={checkedIn === undefined ? '' : String(checkedIn)}
          onChange={(change) => setParam('checked_in', change.target.value)}
          options={CHECKED_IN_OPTIONS}
        />
      </div>
      <BookingStatusFilter
        value={status}
        onChange={(value) => setParam('status', value)}
      />
      <BookingsTable
        filter={{ eventId, status, checkedIn, offset }}
        chips={chips}
        onClearFilters={clearFilters}
        onOffsetChange={setOffset}
        onSelect={openBooking}
      />
      <BookingPanel
        bookingId={readId(params.get('booking'))}
        onClose={() => setParam('booking', undefined)}
      />
    </div>
  );
}
