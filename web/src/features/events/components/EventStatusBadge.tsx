import { isToday } from '@/shared/lib/dates';
import { Badge } from '@/shared/ui/Badge';
import type { TicketEvent } from '../api/events';
import { hasEnded } from '../model/ended';

export function EventStatusBadge({ event }: { event: TicketEvent }) {
  if (event.status === 'cancelled') {
    return <Badge tone="warning">Cancelled</Badge>;
  }
  if (hasEnded(event)) {
    return <Badge tone="neutral">Ended</Badge>;
  }
  if (event.status === 'paused') {
    return <Badge tone="neutral">Sales paused</Badge>;
  }
  if (isToday(event.starts_at)) {
    return <Badge tone="success">Today</Badge>;
  }
  return null;
}
