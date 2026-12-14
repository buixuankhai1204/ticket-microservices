import { describe, expect, it } from 'vitest';
import type { AdminEvent } from './event';
import { sellThrough, startingSoon } from './overview';

const NOW = Date.parse('2030-07-01T12:00:00Z');

function event(
  id: string,
  starts_at: string,
  ends_at: string,
  status: AdminEvent['status'] = 'on_sale',
): AdminEvent {
  return {
    id,
    name: id,
    description: '',
    venue: 'Main hall',
    starts_at,
    ends_at,
    created_at: '2030-06-01T12:00:00Z',
    status,
    cancel_reason: null,
    seats: { capacity: 100, available: 100, reserved: 0, booked: 0 },
  };
}

describe('overview figures', () => {
  it('keeps running events and those starting within seven days, soonest first', () => {
    const events = [
      event('last-moment', '2030-07-08T12:00:00Z', '2030-07-08T15:00:00Z'),
      event('too-far', '2030-07-08T12:00:01Z', '2030-07-08T15:00:00Z'),
      event('running', '2030-07-01T10:00:00Z', '2030-07-01T13:00:00Z'),
      event('just-ended', '2030-07-01T09:00:00Z', '2030-07-01T12:00:00Z'),
      event(
        'called-off',
        '2030-07-02T12:00:00Z',
        '2030-07-02T15:00:00Z',
        'cancelled',
      ),
      event(
        'unpublished',
        '2030-07-03T12:00:00Z',
        '2030-07-03T15:00:00Z',
        'draft',
      ),
    ];

    expect(startingSoon(events, NOW).map(({ id }) => id)).toEqual([
      'running',
      'unpublished',
      'last-moment',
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
