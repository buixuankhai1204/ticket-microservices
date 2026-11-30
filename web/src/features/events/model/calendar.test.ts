import { describe, expect, it } from 'vitest';
import { toCalendarFile } from './calendar';

const entry = {
  uid: 'event-1',
  title: 'Rock, Paper; Scissors',
  location: 'Hall\\East',
  description: `Line one\r\nEND:VEVENT\n${'é'.repeat(100)}`,
  url: 'https://tickets.test/events/event-1',
  startsAt: '2030-01-01T19:00:00+07:00',
  endsAt: '2030-01-01T21:30:00.500+07:00',
};

describe('calendar file', () => {
  it('writes UTC times and keeps text from becoming calendar syntax', () => {
    const file = toCalendarFile(entry, Date.parse('2029-12-01T00:00:00Z'));
    const lines = file.split('\r\n');
    const unfolded = file.replaceAll('\r\n ', '').split('\r\n');

    expect(unfolded).toContain('DTSTART:20300101T120000Z');
    expect(unfolded).toContain('DTEND:20300101T143000Z');
    expect(unfolded).toContain('SUMMARY:Rock\\, Paper\\; Scissors');
    expect(unfolded).toContain('LOCATION:Hall\\\\East');
    expect(unfolded).toContain(
      `DESCRIPTION:Line one\\nEND:VEVENT\\n${'é'.repeat(100)}`,
    );
    expect(unfolded.filter((line) => line === 'END:VEVENT')).toHaveLength(1);
    expect(
      Math.max(...lines.map((line) => new TextEncoder().encode(line).length)),
    ).toBeLessThanOrEqual(75);
  });
});
