import { Link } from 'react-router';
import { formatEventTime } from '@/shared/lib/dates';
import { EmptyState } from '@/shared/ui/EmptyState';
import type { AttentionItem } from '../model/overview';
import { AdminStatusBadge } from './AdminStatusBadge';

export function AttentionList({
  items,
  emptyTitle,
}: {
  items: AttentionItem[];
  emptyTitle: string;
}) {
  if (items.length === 0) {
    return <EmptyState title={emptyTitle} />;
  }
  return (
    <ul className="divide-y divide-line rounded-card border border-line bg-surface">
      {items.map(({ event, reason }) => (
        <li
          key={event.id}
          className="flex flex-wrap items-center gap-3 px-3 py-2 text-small"
        >
          <AdminStatusBadge status={event.status} />
          <Link
            to={`/admin/events/${event.id}`}
            className="font-medium break-words underline"
          >
            {event.name}
          </Link>
          <span className="text-ink-muted">
            {formatEventTime(event.starts_at)}
          </span>
          <span className="text-ink-muted">{reason}</span>
        </li>
      ))}
    </ul>
  );
}
