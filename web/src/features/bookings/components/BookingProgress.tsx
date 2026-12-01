import { cn } from '@/shared/ui/cn';
import type { Booking } from '../api/bookings';

const endings = {
  pending: { label: 'Confirmed', current: 1 },
  held: { label: 'Confirmation', current: 2 },
  confirmed: { label: 'Confirmed', current: 2 },
  cancelled: { label: 'Cancelled', current: 2 },
} as const;

export function BookingProgress({ status }: { status: Booking['status'] }) {
  const { label, current } = endings[status];
  const steps = ['Seats chosen', 'Reservation', label];

  return (
    <ol aria-label="Booking progress" className="grid grid-cols-3 gap-2">
      {steps.map((step, index) => (
        <li
          key={step}
          aria-current={index === current ? 'step' : undefined}
          className={cn(
            'border-t-4 pt-2 text-xs font-medium sm:text-sm',
            index > current && 'border-slate-300 text-slate-500',
            index <= current && 'border-brand-700',
            status === 'confirmed' && 'border-green-700',
            status === 'cancelled' &&
              index === current &&
              'border-red-700 text-red-800',
          )}
        >
          {step}
          {index < current && <span className="sr-only">, done</span>}
        </li>
      ))}
    </ol>
  );
}
