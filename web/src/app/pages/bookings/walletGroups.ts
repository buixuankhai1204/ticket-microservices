import type { Booking } from '@/features/bookings/api/bookings';
import type { TicketEvent } from '@/features/events/api/events';
import { hasEnded } from '@/features/events/model/ended';

export type WalletGroup = 'upcoming' | 'past' | 'unknown';

export interface EventLookup {
  data: TicketEvent | undefined;
  errorUpdateCount: number;
}

export function walletGroupOf(
  booking: Booking,
  lookup: EventLookup | undefined,
  now = Date.now(),
): WalletGroup {
  if (booking.status === 'cancelled') {
    return 'past';
  }
  if (lookup?.data) {
    return hasEnded(lookup.data, now) ? 'past' : 'upcoming';
  }
  return lookup && lookup.errorUpdateCount > 0 ? 'unknown' : 'upcoming';
}

export function isMuted(group: WalletGroup, booking: Booking): boolean {
  return group === 'past' || booking.status === 'cancelled';
}

export function byStart(
  lookupOf: (booking: Booking) => EventLookup | undefined,
) {
  return (a: Booking, b: Booking): number => {
    const first = lookupOf(a)?.data?.starts_at;
    const second = lookupOf(b)?.data?.starts_at;
    if (first && second) {
      return Date.parse(first) - Date.parse(second);
    }
    return 0;
  };
}
