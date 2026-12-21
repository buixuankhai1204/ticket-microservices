import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { hasStatus } from '@/shared/api/errors';
import { formatDateTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Notice } from '@/shared/ui/Notice';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
import { useOrder } from '../api/orders';
import { describeCancelReason } from '../model/messages';
import { CancelOrder } from './CancelOrder';
import { OrderBadge } from './OrderBadge';

interface OrderDetailsProps {
  orderId: string;
  renderEventName: (eventId: string) => ReactNode;
}

export function OrderDetails({ orderId, renderEventName }: OrderDetailsProps) {
  const { data: order, error, isPending, refetch } = useOrder(orderId);

  if (isPending) {
    return <LoadingState label="Loading the order" />;
  }
  if (!order) {
    return hasStatus(error, 404) || hasStatus(error, 400) ? (
      <EmptyState title="Order not found" />
    ) : (
      <ErrorState error={error} onRetry={() => refetch()} />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {order.status === 'cancelled' && (
        <Notice>{describeCancelReason(order.cancel_reason)}</Notice>
      )}
      <dl className="grid gap-x-6 gap-y-1 text-small sm:grid-cols-[max-content_1fr]">
        <dt className="font-semibold">Event</dt>
        <dd>{renderEventName(order.ticketed_event_id)}</dd>
        <dt className="font-semibold">Status</dt>
        <dd>
          <OrderBadge status={order.status} />
        </dd>
        <dt className="font-semibold">Ordered</dt>
        <dd>{formatDateTime(order.created_at)}</dd>
        <dt className="font-semibold">Booking</dt>
        <dd>
          <Link to={`/bookings/${order.booking_id}`} className="underline">
            View ticket
          </Link>
        </dd>
      </dl>
      <Table label="Ordered items" columns={['Item', 'Qty', 'Price', 'Sum']}>
        {order.items.map((item) => (
          <tr key={item.product_id}>
            <td className="break-words">{item.name}</td>
            <td>{item.quantity}</td>
            <td>{formatMoney(item.unit_price_minor, order.currency)}</td>
            <td>{formatMoney(item.line_total_minor, order.currency)}</td>
          </tr>
        ))}
      </Table>
      <p className="font-semibold">
        Total: {formatMoney(order.total_minor, order.currency)}
      </p>
      <CancelOrder order={order} />
    </div>
  );
}
