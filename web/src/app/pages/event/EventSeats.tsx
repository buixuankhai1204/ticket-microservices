import { Link, useLocation, useNavigate } from 'react-router';
import { BookButton } from '@/features/bookings/components/BookButton';
import { SeatMap } from '@/features/seats/components/SeatMap';
import { SelectionSummary } from '@/features/seats/components/SelectionSummary';
import { useSeatSelection } from '@/features/seats/model/useSeatSelection';
import { useVenueSeats } from '@/features/seats/model/useVenueSeats';
import { useIsMounted } from '@/shared/lib/useIsMounted';
import { loginPath } from '@/shared/session/redirect';
import { useSession } from '@/shared/session/useSession';
import { buttonClass } from '@/shared/ui/Button';

export function EventSeats({ eventId }: { eventId: string }) {
  const venue = useVenueSeats(eventId);
  const selection = useSeatSelection(eventId, {
    shown: venue.shownSeats,
    partial: venue.large,
  });
  const hasSeats = venue.large || (venue.shownSeats?.length ?? 0) > 0;
  const session = useSession();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const stillHere = useIsMounted();

  return (
    <section aria-labelledby="seats-heading" className="flex flex-col gap-3">
      <h2 id="seats-heading" className="text-xl font-semibold">
        Seats
      </h2>
      <SeatMap
        venue={venue}
        selected={selection.selectedIds}
        onToggle={selection.toggle}
      />
      {hasSeats && (
        <SelectionSummary
          selection={selection}
          action={
            session ? (
              <BookButton
                eventId={eventId}
                seatIds={[...selection.selectedIds]}
                onBooked={(booking) => {
                  selection.clear();
                  if (stillHere()) {
                    void navigate(`/bookings/${booking.id}`);
                  }
                }}
                onUnknownOutcome={() => {
                  if (stillHere()) {
                    void navigate('/bookings', {
                      state: { unknownBooking: true },
                    });
                  }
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
