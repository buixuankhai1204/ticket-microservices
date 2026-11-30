import { EmptyState } from '@/shared/ui/EmptyState';
import { PageHeading } from '@/shared/ui/PageHeading';

export function BookingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My bookings" />
      <EmptyState title="Your bookings will be listed here." />
    </div>
  );
}
