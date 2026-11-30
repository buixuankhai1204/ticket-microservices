import { Button, type ButtonVariant } from '@/shared/ui/Button';
import { useToast } from '@/shared/ui/toast';
import type { TicketEvent } from '../api/events';
import { eventUrl } from '../model/eventUrl';

export function ShareButton({
  event,
  variant,
}: {
  event: TicketEvent;
  variant?: ButtonVariant;
}) {
  const toast = useToast();

  const share = async () => {
    const url = eventUrl(event.id);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: event.name, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast('Link copied.');
    } catch {
      toast(`Copy this link: ${url}`);
    }
  };

  return (
    <Button variant={variant} onClick={() => void share()}>
      Share
    </Button>
  );
}
