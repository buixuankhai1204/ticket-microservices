import type { Order } from '../api/orders';

export function testOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    booking_id: 'booking-1',
    ticketed_event_id: 'event-1',
    status: 'placed',
    cancel_reason: null,
    currency: 'USD',
    total_minor: 900,
    item_count: 2,
    items: [
      {
        product_id: 'cola',
        name: 'cola',
        quantity: 2,
        unit_price_minor: 450,
        line_total_minor: 900,
      },
    ],
    created_at: '2026-11-30T10:05:00Z',
    ...overrides,
  };
}
