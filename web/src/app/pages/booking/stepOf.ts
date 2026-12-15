import type { Booking } from '@/features/bookings/api/bookings';

export function stepOf(status: Booking['status']): number | null {
  switch (status) {
    case 'pending':
      return 0;
    case 'held':
      return 1;
    case 'confirmed':
      return 3;
    case 'cancelled':
      return null;
  }
}
