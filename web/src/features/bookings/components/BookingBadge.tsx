import { Badge } from '@/shared/ui/Badge';
import type { Booking } from '../api/bookings';

const looks = {
  pending: { tone: 'warning', label: 'Pending' },
  confirmed: { tone: 'success', label: 'Confirmed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
} as const;

export function BookingBadge({ status }: { status: Booking['status'] }) {
  return <Badge tone={looks[status].tone}>{looks[status].label}</Badge>;
}
