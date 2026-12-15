import { describe, expect, it } from 'vitest';
import type { AdminEvent } from './event';
import {
  dashboardFigures,
  needsAttention,
  sellThrough,
  topEvents,
} from './overview';

const NOW = Date.parse('2030-07-01T12:00:00Z');

function event(
  id: string,
  starts_at: string,
  status: AdminEvent['status'] = 'on_sale',
  booked = 0,
  capacity = 100,
): AdminEvent {
  return {
    id,
    name: id,
    description: '',
    venue: 'Main hall',
    starts_at,
    ends_at: starts_at,
    created_at: '2030-06-01T12:00:00Z',
    status,
    cancel_reason: null,
    seats: { capacity, available: capacity - booked, reserved: 0, booked },
  };
}

describe('dashboard figures', () => {
  it('lists paused events and unsold on-sale events starting within seven days, soonest first', () => {
    const events = [
      event('last-moment', '2030-07-08T12:00:00Z'),
      event('too-far', '2030-07-08T12:00:01Z'),
      event('selling', '2030-07-02T12:00:00Z', 'on_sale', 3),
      event('draft', '2030-07-02T12:00:00Z', 'draft'),
      event('called-off', '2030-07-02T12:00:00Z', 'cancelled'),
      event('paused-late', '2030-09-01T12:00:00Z', 'paused', 5),
      event('paused-soon', '2030-07-03T12:00:00Z', 'paused'),
      event('tomorrow', '2030-07-02T12:00:00Z'),
    ];

    expect(
      needsAttention(events, NOW).map(({ event: { id }, reason }) => [
        id,
        reason,
      ]),
    ).toEqual([
      ['paused-soon', 'Sales are paused'],
      ['paused-late', 'Sales are paused'],
      ['tomorrow', 'Starts within 7 days, no sales'],
      ['last-moment', 'Starts within 7 days, no sales'],
    ]);
  });

  it('counts sales over events that are not cancelled and ranks the five best sellers', () => {
    const events = [
      event('a', '2030-08-01T12:00:00Z', 'on_sale', 30),
      event('b', '2030-08-01T12:00:00Z', 'paused', 10),
      event('c', '2030-08-01T12:00:00Z', 'on_sale', 0),
      event('d', '2030-08-01T12:00:00Z', 'cancelled', 90),
      event('e', '2030-08-01T12:00:00Z', 'on_sale', 50),
      event('f', '2030-08-01T12:00:00Z', 'on_sale', 20),
      event('g', '2030-08-01T12:00:00Z', 'on_sale', 40),
      event('h', '2030-08-01T12:00:00Z', 'draft', 5),
    ];

    expect(dashboardFigures(events)).toEqual({
      onSale: 5,
      seatsSold: 155,
      sellThrough: 22,
    });
    expect(topEvents(events).map(({ id }) => id)).toEqual([
      'e',
      'g',
      'a',
      'f',
      'b',
    ]);
  });

  it.each([
    [29, 100, 29],
    [999, 1000, 99],
    [0, 0, 0],
  ])('reports %i of %i seats as %i%% sold', (booked, capacity, percent) => {
    expect(sellThrough({ booked, capacity, available: 0, reserved: 0 })).toBe(
      percent,
    );
  });
});
