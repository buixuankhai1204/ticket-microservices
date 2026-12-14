import { z } from 'zod';

const EVENT_TEXT_LIMITS = {
  name: 200,
  venue: 200,
  description: 5_000,
};

const withinLength = (max: number) => (value: string) =>
  [...value].length <= max;

export const requiredText = (what: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `Enter ${what}.`)
    .refine(withinLength(max), `Use at most ${max} characters.`);

export const eventFields = {
  name: requiredText('a name', EVENT_TEXT_LIMITS.name),
  venue: requiredText('a venue', EVENT_TEXT_LIMITS.venue),
  description: z
    .string()
    .refine(
      withinLength(EVENT_TEXT_LIMITS.description),
      `Use at most ${EVENT_TEXT_LIMITS.description} characters.`,
    ),
  startsAt: z.string().min(1, 'Enter when it starts.'),
  endsAt: z.string().min(1, 'Enter when it ends.'),
};
