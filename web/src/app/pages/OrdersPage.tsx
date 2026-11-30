import { useLocation } from 'react-router';
import { OrderList } from '@/features/addons/components/OrderList';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { Notice } from '@/shared/ui/Notice';
import { PageHeading } from '@/shared/ui/PageHeading';

export function OrdersPage() {
  const { state } = useLocation();
  const [offset, setOffset] = useOffsetParam();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="My orders" />
      {state?.unknownOrder && (
        <Notice tone="warning">
          We could not confirm whether your order was placed. Check this list
          before you order again.
        </Notice>
      )}
      <OrderList offset={offset} onOffsetChange={setOffset} />
    </div>
  );
}
