import { Link } from 'react-router';
import { formatMoney } from '@/shared/lib/money';
import { Notice } from '@/shared/ui/Notice';
import type { Order } from '../api/orders';
import { describeCancelReason } from '../model/messages';
import { CancelOrder } from './CancelOrder';
import { OrderBadge } from './OrderBadge';

export function BookingOrder({ order }: { order: Order }) {
  return (
    <div className="flex max-w-2xl flex-col items-start gap-3 rounded-card border border-line bg-surface p-4">
      <OrderBadge status={order.status} />
      {order.status === 'cancelled' && (
        <Notice>{describeCancelReason(order.cancel_reason)}</Notice>
      )}
      <ul aria-label="Ordered items" className="w-full text-small">
        {order.items.map((item) => (
          <li key={item.product_id} className="flex justify-between gap-4 py-1">
            <span className="min-w-0 break-words">
              {item.quantity} × {item.name}
            </span>
            <span>{formatMoney(item.line_total_minor, order.currency)}</span>
          </li>
        ))}
      </ul>
      <p className="font-semibold">
        Food and drinks total: {formatMoney(order.total_minor, order.currency)}
      </p>
      <Link to={`/orders/${order.id}`} className="text-small underline">
        View order
      </Link>
      <CancelOrder order={order} />
    </div>
  );
}
