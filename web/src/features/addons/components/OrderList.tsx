import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDateTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';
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
          Order from a confirmed booking.
        </EmptyState>
      ) : (
        <Table
          label="Your orders"
          columns={['Event', 'Ordered', 'Status', 'Items', 'Total', 'Details']}
        >
          {data.data.map((order) => (
            <tr key={order.id}>
              <td className="min-w-32">
                {renderEventName(order.ticketed_event_id)}
              </td>
              <td className="whitespace-nowrap">
                {formatDateTime(order.created_at)}
              </td>
              <td>
                <OrderBadge status={order.status} />
              </td>
              <td>{order.item_count}</td>
              <td>{formatMoney(order.total_minor, order.currency)}</td>
              <td>
                <Link
                  to={`/orders/${order.id}`}
                  aria-label={`View order of ${formatDateTime(order.created_at)}`}
                  className="font-medium underline"
                >
                  View
                </Link>
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pagination page={data.pagination} onChange={onOffsetChange} />
    </div>
  );
}
