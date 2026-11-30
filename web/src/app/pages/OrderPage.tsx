import { useParams } from 'react-router';
import { OrderDetails } from '@/features/addons/components/OrderDetails';
import { EventName } from '@/features/events/components/EventName';
import { PageHeading } from '@/shared/ui/PageHeading';

export function OrderPage() {
  const { orderId = '' } = useParams();

  return (
    <div className="flex flex-col gap-4">
      <PageHeading title="Your order" />
      <OrderDetails
        key={orderId}
        orderId={orderId}
        renderEventName={(eventId) => <EventName eventId={eventId} />}
      />
    </div>
  );
}
