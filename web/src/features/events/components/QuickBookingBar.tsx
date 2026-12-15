import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { formatCardTime } from '@/shared/lib/dates';
import { Button } from '@/shared/ui/Button';
import { SelectField } from '@/shared/ui/SelectField';
import type { TicketEvent } from '../api/events';

export function QuickBookingBar({ events }: { events: TicketEvent[] }) {
  const navigate = useNavigate();
  const [eventId, setEventId] = useState('');
  const [missing, setMissing] = useState(false);

  const submit = (submitted: FormEvent) => {
    submitted.preventDefault();
    if (!eventId) {
      setMissing(true);
      return;
    }
    void navigate(`/events/${encodeURIComponent(eventId)}/book`);
  };

  return (
    <form
      aria-label="Quick booking"
      onSubmit={submit}
      className="flex flex-col gap-3 rounded-card border border-line bg-surface p-4 shadow-raised sm:flex-row sm:items-start"
    >
      <div className="min-w-0 flex-1">
        <SelectField
          label="Event"
          value={eventId}
          error={missing && !eventId ? 'Choose an event to book' : undefined}
          onChange={(change) => {
            setEventId(change.target.value);
            setMissing(false);
          }}
          options={[
            { value: '', label: 'Choose an event' },
            ...events.map((event) => ({
              value: event.id,
              label: `${event.name} · ${formatCardTime(event.starts_at)}`,
            })),
          ]}
        />
      </div>
      <Button type="submit" className="sm:mt-6">
        Book
      </Button>
    </form>
  );
}
