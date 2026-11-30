import type { Booking } from '../api/bookings';

export function testBooking(overrides: Partial<Booking> = {}): Booking {
  return {
    id: 'booking-1',
    event_id: 'event-1',
    seat_ids: ['A 1 1'],
    status: 'pending',
    failure_reason: null,
    created_at: '2026-11-30T10:00:00Z',
    ...overrides,
  };
}
