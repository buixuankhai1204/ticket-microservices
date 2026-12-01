import { Badge } from '@/shared/ui/Badge';
import type { Booking } from '../api/bookings';

export const bookingLooks = {
  pending: { tone: 'warning', label: 'Pending' },
  held: { tone: 'warning', label: 'Awaiting confirmation' },
  confirmed: { tone: 'success', label: 'Confirmed' },
  cancelled: { tone: 'neutral', label: 'Cancelled' },
} as const;

export function BookingBadge({ status }: { status: Booking['status'] }) {
  const { tone, label } = bookingLooks[status];
  return <Badge tone={tone}>{label}</Badge>;
}
