import { useLocation, Link } from 'react-router';
import { useSeatMap } from '@/features/seats/api/seats';
import { SeatMap } from '@/features/seats/components/SeatMap';
import { SelectionSummary } from '@/features/seats/components/SelectionSummary';
import { useSeatSelection } from '@/features/seats/model/useSeatSelection';
import { loginPath } from '@/shared/session/redirect';
import { useSession } from '@/shared/session/useSession';
import { buttonClass } from '@/shared/ui/Button';

export function EventSeats({ eventId }: { eventId: string }) {
  const { data: seats } = useSeatMap(eventId);
  const selection = useSeatSelection(eventId, seats);
  const session = useSession();
  const { pathname } = useLocation();

  return (
    <section aria-labelledby="seats-heading" className="flex flex-col gap-3">
      <h2 id="seats-heading" className="text-xl font-semibold">
        Seats
      </h2>
      <SeatMap
        eventId={eventId}
        selected={selection.selectedIds}
        onToggle={selection.toggle}
      />
      {seats && seats.length > 0 && (
        <SelectionSummary
          selection={selection}
          action={
            !session && (
              <Link to={loginPath(pathname)} className={buttonClass()}>
                Sign in to book
              </Link>
            )
          }
        />
      )}
    </section>
  );
}
