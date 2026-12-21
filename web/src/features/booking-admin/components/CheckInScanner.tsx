import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
} from 'react';
import { hasStatus } from '@/shared/api/errors';
import { Button } from '@/shared/ui/Button';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { TextField } from '@/shared/ui/TextField';
import { useBookingSummary } from '../api/adminBookings';
import { useCheckIns } from '../api/checkIn';
import { acceptedVerdict, rejectedVerdict } from '../model/checkIn';
import { CheckInResult } from './CheckInResult';

export function CheckInScanner({ eventId }: { eventId: string }) {
  const summary = useBookingSummary(eventId);
  const { scans, scan } = useCheckIns(eventId);
  const [entry, setEntry] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
  }, []);

  if (
    hasStatus(summary.error, 403) ||
    scans.some(({ error }) => hasStatus(error, 403))
  ) {
    return <NoAccess />;
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    input.current?.focus();
    const bookingId = entry.trim();
    if (!bookingId) {
      return;
    }
    setEntry('');
    scan(bookingId);
  };

  const keepFocus = ({ target, relatedTarget }: FocusEvent) => {
    if (!relatedTarget || relatedTarget.contains(target)) {
      setTimeout(() => input.current?.focus({ preventScroll: true }));
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <TextField
            ref={input}
            label="Booking id"
            value={entry}
            onChange={(change) => setEntry(change.target.value)}
            onBlur={keepFocus}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="min-h-12 text-body"
          />
        </div>
        <Button type="submit" className="min-h-12">
          Check in
        </Button>
      </form>
      {summary.error && (
        <ErrorState
          error={summary.error}
          message="The checked-in count could not be loaded."
          onRetry={() => summary.refetch()}
        />
      )}
      <div aria-live="polite" className="flex flex-col gap-3">
        {summary.data && (
          <p className="text-title font-semibold tabular-nums">
            Checked in {summary.data.checked_in_seats} of{' '}
            {summary.data.confirmed_seats} seats
          </p>
        )}
        {scans.map(({ id, bookingId, booking, error }) => (
          <CheckInResult
            key={id}
            bookingId={bookingId}
            verdict={
              booking
                ? acceptedVerdict(booking)
                : error
                  ? rejectedVerdict(error)
                  : undefined
            }
            compact={scans.length > 1}
          />
        ))}
      </div>
    </div>
  );
}
