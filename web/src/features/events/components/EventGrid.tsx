import { cn } from '@/shared/ui/cn';
import { Skeleton } from '@/shared/ui/Skeleton';
import type { TicketEvent } from '../api/events';
import { EventCard } from './EventCard';

const columns = 'grid gap-4 sm:grid-cols-2 lg:grid-cols-3';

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
      {['first', 'second', 'third'].map((card) => (
        <span
          key={card}
          className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-3"
        >
          <Skeleton className="aspect-video h-auto w-full" />
          <Skeleton className="w-1/2" />
          <Skeleton className="w-3/4" />
        </span>
      ))}
    </output>
  );
}
