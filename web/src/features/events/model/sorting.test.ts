import { describe, expect, it } from 'vitest';
import type { TicketEvent } from '../api/events';
import { groupEvents, sortEvents } from './sorting';

const event = (name: string, month: number): TicketEvent => ({
  id: name,
  name,
  description: '',
  venue: 'Hall',
  starts_at: new Date(2030, month, 15, 19).toISOString(),
  ends_at: new Date(2030, month, 15, 21).toISOString(),
  status: 'on_sale',
});

describe('result order', () => {
  it('heads each month once and keeps ended events together at the end', () => {
    const now = new Date(2030, 5, 20).getTime();
    const events = [
      event('Show 10', 7),
      event('Show 2', 6),
      event('Old', 5),
      event('Show 3', 6),
    ];
    const soonest = [
      events[1],
      events[3],
      events[0],
      events[2],
    ] as TicketEvent[];

    expect(
      groupEvents(soonest, 'soonest', now).map((group) => [
        group.title,
        group.events.length,
      ]),
    ).toEqual([
      ['July 2030', 2],
      ['August 2030', 1],
      ['Past events', 1],
    ]);
    expect(sortEvents(events, 'name').map((each) => each.name)).toEqual([
      'Old',
      'Show 2',
      'Show 3',
      'Show 10',
    ]);
  });
});
