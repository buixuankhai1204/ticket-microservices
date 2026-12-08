import { z } from 'zod';
import type { BookingCancelledInput } from '../../../usecase/handle-booking-cancelled.usecase.js';
import type { BookingConfirmedInput } from '../../../usecase/record-booking-confirmed.usecase.js';
import type { BookingHeldInput } from '../../../usecase/record-booking-held.usecase.js';
import type { ConsumedMessage } from './consumed-message.js';

export class PoisonMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoisonMessageError';
  }
}

const bookingEventSchema = z.object({
  event_id: z.uuid(),
  booking_id: z.uuid(),
  user_id: z.uuid(),
  ticketed_event_id: z.uuid(),
});

const bookingHeldSchema = bookingEventSchema.extend({
  hold_expires_at: z.iso.datetime({ offset: true }),
});

export type BookingEvent =
  | { kind: 'held'; input: BookingHeldInput }
  | { kind: 'confirmed'; input: BookingConfirmedInput }
  | { kind: 'cancelled'; input: BookingCancelledInput }
  | { kind: 'skip'; eventType: string };

function parseJson(message: ConsumedMessage): unknown {
  if (message.value === null || message.value.length === 0) {
    throw new PoisonMessageError('empty payload');
  }
  try {
    return JSON.parse(message.value.toString());
  } catch {
    throw new PoisonMessageError('payload is not valid JSON');
  }
}

function parsePayload<T>(
  schema: z.ZodType<T>,
  eventType: string,
  message: ConsumedMessage,
): T {
  const parsed = schema.safeParse(parseJson(message));
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'payload'}: ${issue.message}`)
      .join('; ');
    throw new PoisonMessageError(`invalid ${eventType} payload: ${issues}`);
  }
  return parsed.data;
}

function toInput(payload: z.infer<typeof bookingEventSchema>) {
  return {
    eventId: payload.event_id,
    bookingId: payload.booking_id,
    userId: payload.user_id,
    ticketedEventId: payload.ticketed_event_id,
  };
}

export function parseBookingEvent(message: ConsumedMessage): BookingEvent {
  const eventType = message.headers.event_type;
  if (!eventType) {
    throw new PoisonMessageError('missing event_type header');
  }
  switch (eventType) {
    case 'BookingHeld': {
      const payload = parsePayload(bookingHeldSchema, eventType, message);
      return {
        kind: 'held',
        input: {
          ...toInput(payload),
          holdExpiresAt: new Date(payload.hold_expires_at),
        },
      };
    }
    case 'BookingConfirmed':
      return {
        kind: 'confirmed',
        input: toInput(parsePayload(bookingEventSchema, eventType, message)),
      };
    case 'BookingCancelled':
      return {
        kind: 'cancelled',
        input: toInput(parsePayload(bookingEventSchema, eventType, message)),
      };
    default:
      return { kind: 'skip', eventType };
  }
}
