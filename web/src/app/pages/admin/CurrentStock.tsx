import { useEventMenu } from '@/features/addons/api/menu';
import { formatMoney } from '@/shared/lib/money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LoadingState } from '@/shared/ui/Skeleton';
import { Table } from '@/shared/ui/Table';

export function CurrentStock({ eventId }: { eventId: string }) {
  const { data: items, error, isPending, refetch } = useEventMenu(eventId);

  if (isPending) {
    return <LoadingState label="Loading current stock" />;
  }
  if (!items) {
    return <ErrorState error={error} onRetry={() => refetch()} />;
  }

  return (
    <div className="flex flex-col gap-2">
      <h2 className="font-semibold">On sale now</h2>
      {items.length === 0 ? (
        <EmptyState title="Nothing is on sale for this event" />
      ) : (
        <Table label="On sale now" columns={['Product', 'Price', 'Available']}>
          {items.map((item) => (
            <tr key={item.product.id}>
              <td className="break-words">{item.product.name}</td>
              <td>{formatMoney(item.unit_price_minor, item.currency)}</td>
              <td>{item.stock_available}</td>
            </tr>
          ))}
        </Table>
      )}
      <p className="text-sm text-slate-600">
        Items that are not on sale, and total stock, are not shown yet.
      </p>
    </div>
  );
}
