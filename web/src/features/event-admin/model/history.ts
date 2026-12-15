import { z } from 'zod';
import { pageOf } from '@/shared/api/page';
import { eventStatusSchema } from './event';

const eventChangeSchema = z.object({
  id: z.string(),
  action: z.enum([
    'created',
    'updated',
    'published',
    'paused',
    'resumed',
    'cancelled',
  ]),
  actor_id: z.string(),
  from_status: eventStatusSchema.nullable(),
  to_status: eventStatusSchema.nullable(),
  reason: z.string().nullable(),
  changed_fields: z.array(z.string()),
  occurred_at: z.string(),
});

export const eventHistoryPageSchema = pageOf(eventChangeSchema);

export type EventChange = z.infer<typeof eventChangeSchema>;

export const CHANGE_LABELS: Record<EventChange['action'], string> = {
  created: 'Created',
  updated: 'Details edited',
  published: 'Published',
  paused: 'Sales paused',
  resumed: 'Sales resumed',
  cancelled: 'Event cancelled',
};

const fieldLabels: Record<string, string> = {
  starts_at: 'start',
  ends_at: 'end',
};

export function changedFieldNames(fields: string[]): string {
  return fields.map((field) => fieldLabels[field] ?? field).join(', ');
}
