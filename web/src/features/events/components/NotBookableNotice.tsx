import { Notice } from '@/shared/ui/Notice';
import type { TicketEvent } from '../api/events';
import { whyNotBookable } from '../model/whyNotBookable';

export function NotBookableNotice({ event }: { event: TicketEvent }) {
  const why = whyNotBookable(event);
  if (!why) {
    return null;
  }
  return (
    <Notice tone="warning">
      <p>{why}</p>
      {event.status === 'cancelled' && event.cancel_reason && (
        <p className="mt-1 break-words whitespace-pre-wrap">
          Reason: {event.cancel_reason}
        </p>
      )}
    </Notice>
  );
}
