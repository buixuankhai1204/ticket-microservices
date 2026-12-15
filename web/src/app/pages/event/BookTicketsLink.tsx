import { Link } from 'react-router';
import { buttonClass, type ButtonVariant } from '@/shared/ui/Button';

export function bookPath(eventId: string): string {
  return `/events/${encodeURIComponent(eventId)}/book`;
}

export function BookTicketsLink({
  eventId,
  variant,
  className,
}: {
  eventId: string;
  variant: ButtonVariant;
  className?: string;
}) {
  return (
    <Link to={bookPath(eventId)} className={buttonClass(variant, className)}>
      Book tickets
    </Link>
  );
}
