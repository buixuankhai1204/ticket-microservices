import { formatCardTime } from '@/shared/lib/dates';
import type { TicketEvent } from '../api/events';
import { PosterArt } from '@/shared/ui/PosterArt';

export function SuggestionText({ event }: { event: TicketEvent }) {
  return (
    <>
      <PosterArt
        seed={event.id}
        className="h-10 w-14 shrink-0 rounded-control"
      />
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold break-words">{event.name}</span>
        <span className="text-caption break-words text-ink-muted">
          {formatCardTime(event.starts_at)} · {event.venue}
        </span>
      </span>
    </>
  );
}
