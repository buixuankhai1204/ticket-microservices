import { Button, type ButtonVariant } from '@/shared/ui/Button';
import type { TicketEvent } from '../api/events';
import { toCalendarFile } from '../model/calendar';
import { eventUrl } from '../model/eventUrl';

function download(event: TicketEvent) {
  const file = toCalendarFile({
    uid: event.id,
    title: event.name,
    location: event.venue,
    description: event.description,
    url: eventUrl(event.id),
    startsAt: event.starts_at,
    endsAt: event.ends_at,
  });
  const url = URL.createObjectURL(
    new Blob([file], { type: 'text/calendar;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = 'event.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function CalendarButton({
  event,
  variant,
}: {
  event: TicketEvent;
  variant?: ButtonVariant;
}) {
  return (
    <Button variant={variant} onClick={() => download(event)}>
      Add to calendar
    </Button>
  );
}
