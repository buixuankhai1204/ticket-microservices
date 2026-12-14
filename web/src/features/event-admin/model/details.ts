import { z } from 'zod';
import { eventFields } from '@/shared/lib/eventFields';
import type { AdminEventDetail } from './event';

function toDateTimeInput(iso: string): string {
  const date = new Date(iso);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

export function detailsValues(event: AdminEventDetail) {
  return {
    name: event.name,
    venue: event.venue,
    description: event.description,
    startsAt: toDateTimeInput(event.starts_at),
    endsAt: toDateTimeInput(event.ends_at),
  };
}

export function eventDetailsSchema(event: AdminEventDetail) {
  const saved = detailsValues(event);
  const instant = (field: 'startsAt' | 'endsAt', typed: string, iso: string) =>
    typed === saved[field] ? iso : new Date(typed).toISOString();

  return z
    .object(eventFields)
    .superRefine(({ startsAt, endsAt }, context) => {
      const report = (message: string) =>
        context.addIssue({ code: 'custom', path: ['endsAt'], message });
      if (Date.parse(endsAt) <= Date.parse(startsAt)) {
        report('The end must be after the start.');
      } else if (Date.parse(endsAt) <= Date.now()) {
        report('The end must be in the future.');
      }
    })
    .transform((values) => ({
      name: values.name,
      description: values.description,
      venue: values.venue,
      starts_at: instant('startsAt', values.startsAt, event.starts_at),
      ends_at: instant('endsAt', values.endsAt, event.ends_at),
    }));
}

export type EventDetailsRequest = z.output<
  ReturnType<typeof eventDetailsSchema>
>;

type Field = keyof EventDetailsRequest;

const fields: Field[] = [
  'name',
  'description',
  'venue',
  'starts_at',
  'ends_at',
];

function same(field: Field, left: string, right: string): boolean {
  return field === 'starts_at' || field === 'ends_at'
    ? Date.parse(left) === Date.parse(right)
    : left === right;
}

export function applyEdits(
  loaded: AdminEventDetail,
  latest: AdminEventDetail,
  typed: EventDetailsRequest,
): EventDetailsRequest | null {
  const request: EventDetailsRequest = {
    name: latest.name,
    description: latest.description,
    venue: latest.venue,
    starts_at: latest.starts_at,
    ends_at: latest.ends_at,
  };
  for (const field of fields) {
    if (same(field, typed[field], loaded[field])) {
      continue;
    }
    if (
      !same(field, latest[field], loaded[field]) &&
      !same(field, latest[field], typed[field])
    ) {
      return null;
    }
    request[field] = typed[field];
  }
  return request;
}

export function emailsTicketHolders(
  event: AdminEventDetail,
  request: EventDetailsRequest,
): boolean {
  return (
    (event.status === 'on_sale' || event.status === 'paused') &&
    (!same('starts_at', request.starts_at, event.starts_at) ||
      !same('ends_at', request.ends_at, event.ends_at))
  );
}
