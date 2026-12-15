import { cn } from '@/shared/ui/cn';

export const bookingSteps = [
  'Seats',
  'Food and drinks',
  'Review',
  'Ticket',
] as const;

export function BookingStepper({ current }: { current: number }) {
  return (
    <nav aria-label="Booking steps">
      <ol className="grid grid-cols-4 gap-2">
        {bookingSteps.map((step, index) => {
          const done = index < current;
          return (
            <li
              key={step}
              aria-current={index === current ? 'step' : undefined}
              className={cn(
                'flex flex-col gap-1 border-t-4 pt-2 text-caption font-medium sm:flex-row sm:items-center sm:gap-2 sm:text-small',
                index === current && 'border-primary text-ink',
                done && 'border-success text-ink',
                index > current && 'border-line text-ink-muted',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-pill border text-caption',
                  index === current &&
                    'border-primary bg-primary text-on-primary',
                  done && 'border-success bg-success text-on-primary',
                  index > current && 'border-line-strong text-ink-muted',
                )}
              >
                {done ? '✓' : index + 1}
              </span>
              <span>
                {step}
                {done && <span className="sr-only">, done</span>}
                {index === current && (
                  <span className="sr-only">, current</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
