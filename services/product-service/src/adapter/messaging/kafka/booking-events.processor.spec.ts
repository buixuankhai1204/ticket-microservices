import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { HandleBookingCancelledUseCase } from '../../../usecase/handle-booking-cancelled.usecase.js';
import type { RecordBookingConfirmedUseCase } from '../../../usecase/record-booking-confirmed.usecase.js';
import type { RecordBookingHeldUseCase } from '../../../usecase/record-booking-held.usecase.js';
import { BookingEventsProcessor } from './booking-events.processor.js';
import { ConsumerLifecycle } from './consumer-lifecycle.js';
import type { DeadLetterRecord } from './dead-letter.publisher.js';

function bookingHeld(holdExpiresAt?: string) {
  return {
    event_id: randomUUID(),
    booking_id: randomUUID(),
    user_id: randomUUID(),
    ticketed_event_id: randomUUID(),
    seat_ids: [randomUUID()],
    hold_expires_at: holdExpiresAt,
    occurred_at: '2026-12-08T10:00:00.123456789Z',
  };
}

async function consume(payload: object) {
  const calls: Array<{ useCase: string; input: unknown }> = [];
  const deadLetters: DeadLetterRecord[] = [];
  const spy = (useCase: string) => ({
    execute: async (input: unknown) => {
      calls.push({ useCase, input });
    },
  });
  const processor = new BookingEventsProcessor(
    spy('held') as unknown as RecordBookingHeldUseCase,
    spy('confirmed') as unknown as RecordBookingConfirmedUseCase,
    spy('cancelled') as unknown as HandleBookingCancelledUseCase,
    {
      publish: async (record) => {
        deadLetters.push(record);
      },
    },
    { maxAttempts: 1, baseDelayMs: 1, maxDelayMs: 1 },
    new ConsumerLifecycle(),
  );
  await processor.process(
    {
      topic: 'booking.events',
      partition: 0,
      offset: '7',
      key: null,
      value: Buffer.from(JSON.stringify(payload)),
      headers: { event_type: 'BookingHeld' },
    },
    { heartbeat: async () => undefined },
  );
  return { calls, deadLetters };
}

describe('BookingHeld', () => {
  it('records the hold, reading the nanosecond expiry booking-service writes', async () => {
    const payload = bookingHeld('2026-12-08T10:10:00.123456789Z');

    const { calls, deadLetters } = await consume(payload);

    expect(calls).toEqual([
      {
        useCase: 'held',
        input: {
          eventId: payload.event_id,
          bookingId: payload.booking_id,
          userId: payload.user_id,
          ticketedEventId: payload.ticketed_event_id,
          holdExpiresAt: new Date('2026-12-08T10:10:00.123Z'),
        },
      },
    ]);
    expect(deadLetters).toEqual([]);
  });

  it.each([undefined, 'in ten minutes', '2026-12-08T10:10:00'])(
    'is dead-lettered as poison when its expiry is %s',
    async (holdExpiresAt) => {
      const { calls, deadLetters } = await consume(bookingHeld(holdExpiresAt));

      expect(calls).toEqual([]);
      expect(deadLetters).toHaveLength(1);
      expect(deadLetters[0].sourceTopic).toBe('booking.events');
      expect(deadLetters[0].reason).toMatch(
        /^poison: invalid BookingHeld payload: hold_expires_at/,
      );
    },
  );
});
