import { describe, expect, it } from 'vitest';
import type { TicketEvent } from '../api/events';
import {
  firstNonEmptyTab,
  groupByPosterTab,
  heroEvents,
  nextNonEmptyTab,
} from './home';

const now = new Date(2030, 5, 10, 15, 0).getTime();

function at(
  daysAhead: number,
  hour: number,
  status: TicketEvent['status'] = 'on_sale',
) {
  const start = new Date(2030, 5, 10 + daysAhead, hour, 0);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  return {
    id: `d${daysAhead}h${hour}${status}`,
    name: 'Show',
    description: '',
    venue: 'Hall',
    starts_at: start.toISOString(),
    ends_at: end.toISOString(),
    status,
  } satisfies TicketEvent;
}

const ids = (events: TicketEvent[]) => events.map((event) => event.id);

describe('home poster tabs', () => {
  it('puts each on-sale event that has not ended in exactly one window', () => {
    const running = at(0, 14);
    const tonight = at(0, 20);
    const tomorrow = at(1, 9);
    const sixthDay = at(6, 23);
    const seventhDay = at(7, 0);
    const later = at(40, 19);
    const ended = at(-1, 10);
    const paused = at(2, 10, 'paused');
    const cancelled = at(2, 12, 'cancelled');

    const groups = groupByPosterTab(
      [
        later,
        cancelled,
        seventhDay,
        ended,
        sixthDay,
        paused,
        tomorrow,
        tonight,
        running,
      ],
      now,
    );

    expect(ids(groups.now)).toEqual([running.id, tonight.id]);
    expect(ids(groups.week)).toEqual([tomorrow.id, sixthDay.id]);
    expect(ids(groups.soon)).toEqual([seventhDay.id, later.id]);
  });

  it('keeps the five soonest on-sale events in the hero', () => {
    const events = [8, 3, 1, 6, 2, 5, 4].map((day) => at(day, 18));
    const paused = at(0, 20, 'paused');

    expect(
      heroEvents([...events, paused], now).map((event) =>
        new Date(event.starts_at).getDate(),
      ),
    ).toEqual([11, 12, 13, 14, 15]);
  });

  it('finds the next non-empty tab for an empty one', () => {
    const groups = groupByPosterTab([at(40, 19)], now);

    expect(firstNonEmptyTab(groups)).toBe('soon');
    expect(nextNonEmptyTab(groups, 'now')).toBe('soon');
    expect(nextNonEmptyTab(groups, 'soon')).toBeNull();
  });
});
