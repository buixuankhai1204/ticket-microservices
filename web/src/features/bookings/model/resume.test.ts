import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/errors';
import { testBooking } from '../testing/booking';
import { bookingCreatedSince, isCreateOutcomeUnknown } from './resume';

const http = (status: number) =>
  new ApiError({ kind: 'http', message: 'x', status });

describe('a create whose outcome is unknown', () => {
  it.each([
    [new ApiError({ kind: 'timeout', message: 'x' }), true],
    [new ApiError({ kind: 'network', message: 'x' }), true],
    [new ApiError({ kind: 'invalid_response', message: 'x' }), true],
    [http(502), true],
    [http(503), true],
    [http(504), true],
    [http(500), false],
    [http(409), false],
    [http(400), false],
    [new Error('x'), false],
  ])('is told apart from one the server answered: %#', (error, unknown) => {
    expect(isCreateOutcomeUnknown(error)).toBe(unknown);
  });
});

describe('finding the booking a lost create made', () => {
  const startedAt = Date.parse('2026-12-15T10:00:00Z');
  const make = (overrides: Parameters<typeof testBooking>[0]) =>
    testBooking({ created_at: '2026-12-15T10:00:01Z', ...overrides });

  it('takes a pending or held booking for the event made since the request began', () => {
    const found = make({ id: 'held', status: 'held' });
    expect(
      bookingCreatedSince([found], 'event-1', ['A 1 1'], startedAt)?.id,
    ).toBe('held');
    expect(
      bookingCreatedSince([make({ id: 'p' })], 'event-1', ['A 1 1'], startedAt)
        ?.id,
    ).toBe('p');
  });

  it('leaves out older, cancelled, confirmed, other-event and other-seat bookings', () => {
    const bookings = [
      make({ id: 'older', created_at: '2026-12-15T09:59:00Z' }),
      make({ id: 'cancelled', status: 'cancelled' }),
      make({ id: 'confirmed', status: 'confirmed' }),
      make({ id: 'other', event_id: 'event-2' }),
      make({ id: 'seats', seat_ids: ['A 1 2'] }),
    ];
    expect(
      bookingCreatedSince(bookings, 'event-1', ['A 1 1'], startedAt),
    ).toBeUndefined();
  });
});
