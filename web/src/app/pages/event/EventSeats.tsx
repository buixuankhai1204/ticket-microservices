import { Link, useLocation, useNavigate } from 'react-router';
import { BookButton } from '@/features/bookings/components/BookButton';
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
  const navigate = useNavigate();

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
            session ? (
              <BookButton
                eventId={eventId}
                seatIds={selection.selectedSeats.map((seat) => seat.id)}
                onBooked={(booking) => {
                  selection.clear();
                  void navigate(`/bookings/${booking.id}`);
                }}
                onUnknownOutcome={() => {
                  void navigate('/bookings', {
                    state: { unknownBooking: true },
                  });
                }}
              />
            ) : (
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
