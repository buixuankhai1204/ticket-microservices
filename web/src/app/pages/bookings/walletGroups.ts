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

export function isMuted(group: WalletGroup): boolean {
  return group === 'past';
}

export function byStart(
  lookupOf: (booking: Booking) => EventLookup | undefined,
  direction: 'soonest' | 'latest',
) {
  const sign = direction === 'soonest' ? 1 : -1;
  return (a: Booking, b: Booking): number => {
    const first = lookupOf(a)?.data?.starts_at;
    const second = lookupOf(b)?.data?.starts_at;
    if (first && second && first !== second) {
      return sign * (Date.parse(first) - Date.parse(second));
    }
    if (Boolean(first) !== Boolean(second)) {
      return first ? -1 : 1;
    }
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  };
}
