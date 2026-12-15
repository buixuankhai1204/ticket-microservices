import { cn } from '@/shared/ui/cn';
import { Skeleton } from '@/shared/ui/Skeleton';
import type { TicketEvent } from '../api/events';
import { EventCard } from './EventCard';

const columns =
  'grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4';

export function EventGrid({
  events,
  className,
}: {
  events: TicketEvent[];
  className?: string;
}) {
  return (
    <ul className={cn(columns, className)}>
      {events.map((event) => (
        <li key={event.id} className="min-w-0">
          <EventCard event={event} />
        </li>
      ))}
    </ul>
  );
}

export function EventGridSkeleton({ label }: { label: string }) {
  return (
    <output className={columns}>
      <span className="sr-only">{label}</span>
      {['first', 'second', 'third', 'fourth'].map((card) => (
        <span key={card} className="flex flex-col gap-2">
          <Skeleton className="aspect-2/3 h-auto w-full rounded-card" />
          <Skeleton className="w-3/4" />
          <Skeleton className="w-1/2" />
        </span>
      ))}
    </output>
  );
}
