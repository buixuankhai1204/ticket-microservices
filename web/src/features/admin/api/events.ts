import { z } from 'zod';
import { request } from '@/shared/api/http';
import type { NewEventRequest } from '../model/eventForm';

export function createEvent(event: NewEventRequest) {
  return request('/events', {
    method: 'POST',
    body: event,
    timeoutMs: 60_000,
    schema: z.object({
      event: z.object({ id: z.string(), name: z.string() }),
      seat_count: z.number().int(),
    }),
  });
}

export type CreatedEvent = Awaited<ReturnType<typeof createEvent>>;
