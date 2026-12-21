import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { buttonClass } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { TicketCard } from '@/shared/ui/TicketCard';
import { useOrderList } from '../api/orders';
import { OrderBadge } from './OrderBadge';

interface OrderListProps {
  offset: number;
  onOffsetChange: (offset: number) => void;
  renderEventName: (eventId: string) => ReactNode;
}

export function OrderList({
  offset,
  onOffsetChange,
  renderEventName,
}: OrderListProps) {
  const { data, error, isPending, refetch } = useOrderList(offset);

  if (isPending) {
    return <LoadingState label="Loading your orders" />;
  }
  if (!data) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="Your orders"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {data.pagination.total === 0 ? (
        <EmptyState title="You have no orders yet">
          Order from a booking once your seats are held.
        </EmptyState>
      ) : (
        <ul aria-label="Your orders" className="flex flex-col gap-3">
          {data.data.map((order) => (
            <TicketCard
              key={order.id}
              tone={order.status === 'placed' ? 'success' : 'neutral'}
            >
              <div className="flex min-w-0 flex-1 basis-56 flex-col items-start gap-1">
                <p className="font-semibold">
                  {renderEventName(order.ticketed_event_id)}
                </p>
                <p className="text-small text-ink-muted">
                  {order.item_count} {order.item_count === 1 ? 'item' : 'items'}{' '}
                  · Ordered {formatDateTime(order.created_at)}
                </p>
                <OrderBadge status={order.status} />
              </div>
              <p className="font-semibold">
                {formatMoney(order.total_minor, order.currency)}
              </p>
              <Link
                to={`/orders/${order.id}`}
                aria-label={`View order of ${formatDateTime(order.created_at)}`}
                className={buttonClass('secondary')}
              >
                View order
              </Link>
            </TicketCard>
          ))}
        </ul>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
