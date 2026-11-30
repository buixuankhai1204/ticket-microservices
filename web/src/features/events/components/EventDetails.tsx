import { formatEventTime } from '@/shared/lib/dates';
import type { TicketEvent } from '../api/events';

export function EventDetails({ event }: { event: TicketEvent }) {
  return (
    <div className="flex flex-col gap-3">
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="font-semibold">Venue</dt>
        <dd className="break-words">{event.venue}</dd>
        <dt className="font-semibold">Starts</dt>
        <dd>{formatEventTime(event.starts_at)}</dd>
        <dt className="font-semibold">Ends</dt>
        <dd>{formatEventTime(event.ends_at)}</dd>
      </dl>
      {event.description && (
        <p className="break-words whitespace-pre-line">{event.description}</p>
      )}
    </div>
  );
}
