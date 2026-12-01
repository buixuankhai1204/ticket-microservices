import type { Booking } from '../api/bookings';

export function holdDeadline(booking: Booking, receivedAt: number): number {
  return receivedAt + (booking.hold_seconds_remaining ?? 0) * 1_000;
}

export function formatCountdown(seconds: number): string {
  const rest = String(seconds % 60).padStart(2, '0');
  return `${Math.floor(seconds / 60)}:${rest}`;
}
