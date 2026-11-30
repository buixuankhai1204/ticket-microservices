import { useLocation } from 'react-router';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';

export function BookingsPage() {
  const { state } = useLocation();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My bookings" />
      {state?.unknownBooking && (
        <Notice tone="warning">
          We could not confirm whether your booking was made. Check your
          bookings before you book again.
        </Notice>
      )}
      <EmptyState title="Your bookings will be listed here." />
    </div>
  );
}
