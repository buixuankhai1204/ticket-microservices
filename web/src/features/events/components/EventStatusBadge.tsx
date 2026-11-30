import { isToday } from '@/shared/lib/dates';
import { Badge } from '@/shared/ui/Badge';
import type { TicketEvent } from '../api/events';
import { hasEnded } from '../model/ended';

export function EventStatusBadge({ event }: { event: TicketEvent }) {
  if (hasEnded(event)) {
    return <Badge tone="neutral">Ended</Badge>;
  }
  if (isToday(event.starts_at)) {
    return <Badge tone="success">Today</Badge>;
  }
  return null;
}
