import { describe, expect, it } from 'vitest';
import type { TicketEvent } from '../api/events';
import { matchesQuery, soonestFirst } from './search';

const event = (id: string, starts: string): TicketEvent => ({
  id,
  name: 'Café Nights',
  description: 'Acoustic set',
  venue: 'Riverside Hall',
  starts_at: `${starts}T19:00:00Z`,
  ends_at: `${starts}T21:00:00Z`,
  status: 'on_sale',
});

describe('event search', () => {
  it('needs every word, in any field, ignoring case and accents', () => {
    const one = event('a', '2030-01-01');

    expect(matchesQuery(one, '  cafe  RIVERSIDE acoustic ')).toBe(true);
    expect(matchesQuery(one, 'cafe arena')).toBe(false);
  });

  it('lists coming events soonest first, then ended ones latest first', () => {
    const now = Date.parse('2030-06-01T00:00:00Z');
    const events = [
      event('old', '2030-01-01'),
      event('later', '2030-09-01'),
      event('recent', '2030-05-01'),
      event('next', '2030-07-01'),
    ];

    expect(soonestFirst(events, now).map((each) => each.id)).toEqual([
      'next',
      'later',
      'recent',
      'old',
    ]);
  });
});
