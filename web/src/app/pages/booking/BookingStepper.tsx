import { Stepper } from '@/shared/ui/Stepper';

const bookingSteps = ['Seats', 'Food and drinks', 'Review', 'Ticket'] as const;

export function BookingStepper({ current }: { current: number }) {
  return (
    <Stepper label="Booking steps" steps={bookingSteps} current={current} />
  );
}
