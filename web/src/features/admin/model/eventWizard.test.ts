import { describe, expect, it } from 'vitest';
import { rejectionStep } from './eventWizard';

describe('rejectionStep', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');

  it.each([
    ['invalid seat layout', '2027-02-01T10:00', 2],
    ['seat layout exceeds the per-event maximum', '2027-02-01T10:00', 2],
    ['event requires at least one seat', '2027-02-01T10:00', 2],
    ['invalid event', '2026-12-01T10:00', 1],
    ['invalid event', '2027-02-01T10:00', 0],
    ['request body must be valid JSON', '2027-02-01T10:00', null],
  ])('sends "%s" with end %s to step %s', (message, endsAt, step) => {
    expect(rejectionStep(message, endsAt, now)).toBe(step);
  });
});
