import { Badge } from '@/shared/ui/Badge';
import type { Order } from '../api/orders';

export function OrderBadge({ status }: { status: Order['status'] }) {
  return status === 'placed' ? (
    <Badge tone="success">Placed</Badge>
  ) : (
    <Badge tone="neutral">Cancelled</Badge>
  );
}
