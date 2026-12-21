import { cn } from '@/shared/ui/cn';
import { seatLooks } from './seatLooks';

export function SeatLegend() {
  return (
    <ul aria-label="Seat legend" className="flex flex-wrap gap-4 text-small">
      {Object.values(seatLooks).map((look) => (
        <li key={look.name} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              'flex size-6 items-center justify-center rounded-control border text-caption',
              look.className,
            )}
          >
            {look.mark ?? '1'}
          </span>
          {look.name}
        </li>
      ))}
    </ul>
  );
}
