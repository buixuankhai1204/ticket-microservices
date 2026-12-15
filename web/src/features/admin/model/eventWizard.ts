export const wizardSteps = ['Basics', 'Schedule', 'Seating', 'Review'] as const;

export const BASICS = 0;
export const SCHEDULE = 1;
export const SEATING = 2;
export const REVIEW = 3;

export function rejectionStep(
  message: string,
  endsAt: string,
  now: number,
): number | null {
  const text = message.toLowerCase();
  if (text.includes('seat')) {
    return SEATING;
  }
  if (text.includes('invalid event')) {
    return Date.parse(endsAt) <= now ? SCHEDULE : BASICS;
  }
  return null;
}
