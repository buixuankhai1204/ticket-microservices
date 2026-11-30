import { EmptyState } from '@/shared/ui/EmptyState';
import { PageHeading } from '@/shared/ui/PageHeading';

export function EventsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Events" />
      <EmptyState title="Events will be listed here." />
    </div>
  );
}
