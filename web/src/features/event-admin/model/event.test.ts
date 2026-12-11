import { describe, expect, it } from 'vitest';
import { adminEventPageSchema } from './event';

describe('admin event response mapping', () => {
  it('maps paginated API items to typed event rows', () => {
    const page = adminEventPageSchema.parse({
      data: [
        {
          event: {
            id: 'event-1',
            name: 'Jazz night',
            description: 'Live jazz',
            venue: 'Main hall',
            starts_at: '2030-07-01T18:00:00Z',
            ends_at: '2030-07-01T21:00:00Z',
            created_at: '2030-06-01T12:00:00Z',
            status: 'on_sale',
            cancel_reason: null,
          },
          seats: { capacity: 100, available: 30, reserved: 10, booked: 60 },
        },
      ],
      pagination: { limit: 20, offset: 0, total: 1, has_more: false },
    });

    expect(page.data[0]).toEqual({
      id: 'event-1',
      name: 'Jazz night',
      description: 'Live jazz',
      venue: 'Main hall',
      starts_at: '2030-07-01T18:00:00Z',
      ends_at: '2030-07-01T21:00:00Z',
      created_at: '2030-06-01T12:00:00Z',
      status: 'on_sale',
      cancel_reason: null,
      seats: { capacity: 100, available: 30, reserved: 10, booked: 60 },
    });
    expect(page.pagination).toEqual({
      limit: 20,
      offset: 0,
      total: 1,
      has_more: false,
    });
  });
});
