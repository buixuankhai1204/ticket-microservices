import { describe, expect, it } from 'vitest';
import { rejectionStep } from './eventWizard';

describe('rejectionStep', () => {
  const starts = '2027-01-01T19:00';

  it.each([
    ['invalid seat layout', '2027-01-01T21:00', 2],
    ['seat layout exceeds the per-event maximum', '2027-01-01T21:00', 2],
    ['event requires at least one seat', '2027-01-01T21:00', 2],
    ['invalid event', '2027-01-01T19:00', 1],
    ['invalid event', '2027-01-01T18:00', 1],
    ['invalid event', '2027-01-01T21:00', 0],
    ['request body must be valid JSON', '2027-01-01T21:00', null],
  ])('sends "%s" with end %s to step %s', (message, endsAt, step) => {
    expect(rejectionStep(message, starts, endsAt)).toBe(step);
  });
});
