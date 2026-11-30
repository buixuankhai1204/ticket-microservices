import { useLocation } from 'react-router';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';

export function OrdersPage() {
  const { state } = useLocation();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My orders" />
      {state?.unknownOrder && (
        <Notice tone="warning">
          We could not confirm whether your order was placed. Check your orders
          before you order again.
        </Notice>
      )}
      <EmptyState title="Your orders will be listed here." />
    </div>
  );
}
