import { formatMoney } from '@/shared/lib/money';
import { Badge } from '@/shared/ui/Badge';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Table } from '@/shared/ui/Table';
import type { InventoryEntry } from '../api/inventory';

function SaleState({ entry }: { entry: InventoryEntry }) {
  if (entry.product.status === 'inactive') {
    return <Badge tone="neutral">Product inactive</Badge>;
  }
  return entry.status === 'active' ? (
    <Badge tone="success">On sale</Badge>
  ) : (
    <Badge tone="neutral">Not on sale</Badge>
  );
}

export function InventoryTable({ entries }: { entries: InventoryEntry[] }) {
  if (entries.length === 0) {
    return <EmptyState title="No products on this event yet" />;
  }

  return (
    <Table
      label="Event stock"
      columns={['Product', 'Price', 'Available', 'Total', 'State']}
    >
      {entries.map((entry) => (
        <tr key={entry.product_id}>
          <td className="min-w-32 break-words">{entry.product.name}</td>
          <td>{formatMoney(entry.unit_price_minor, entry.product.currency)}</td>
          <td>{entry.stock_available}</td>
          <td>{entry.stock_total}</td>
          <td className="whitespace-nowrap">
            <SaleState entry={entry} />
          </td>
        </tr>
      ))}
    </Table>
  );
}
