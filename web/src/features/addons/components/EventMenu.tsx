import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useEventMenu } from '../api/menu';
import { MenuByCategory } from './MenuByCategory';

export function EventMenu({ eventId }: { eventId: string }) {
  const { data: items, error, isPending, refetch } = useEventMenu(eventId);

  if (isPending) {
    return <LoadingState label="Loading the menu" />;
  }
  if (!items) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }
  if (items.length === 0) {
    return <EmptyState title="Nothing to order for this event" />;
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-ink-muted">
        You can order these from your booking once your seats are held.
      </p>
      <MenuByCategory items={items} />
    </div>
  );
}
