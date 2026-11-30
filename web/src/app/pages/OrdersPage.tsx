import { EmptyState } from '@/shared/ui/EmptyState';
import { PageHeading } from '@/shared/ui/PageHeading';

export function OrdersPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My orders" />
      <EmptyState title="Your orders will be listed here." />
    </div>
  );
}
