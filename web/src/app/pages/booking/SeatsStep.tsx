import { useMemo, useState } from 'react';
import { z } from 'zod';
import { Link, useLocation, useNavigate } from 'react-router';
import { ContinueButton } from '@/features/bookings/components/ContinueButton';
import { SeatMap } from '@/features/seats/components/SeatMap';
import { SelectionSummary } from '@/features/seats/components/SelectionSummary';
import { TicketFinder } from '@/features/seats/components/TicketFinder';
import {
  RELEASE_REFRESH_MS,
  useReleaseWindow,
} from '@/features/seats/model/useReleaseWindow';
import { useSeatSelection } from '@/features/seats/model/useSeatSelection';
import { useVenueSeats } from '@/features/seats/model/useVenueSeats';
import { useIsMounted } from '@/shared/lib/useIsMounted';
import { loginPath } from '@/shared/session/redirect';
import { useSession } from '@/shared/session/useSession';
import { buttonClass } from '@/shared/ui/Button';
import { cn } from '@/shared/ui/cn';
import { Notice } from '@/shared/ui/Notice';

const releasedState = z.object({ released: z.array(z.string()) });

export function SeatsStep({ eventId }: { eventId: string }) {
  const { pathname, state } = useLocation();
  const releasedIds = releasedState.safeParse(state).data?.released;
  const windowOpen = useReleaseWindow(releasedIds ?? []);
  const releasing = useMemo(
    () => new Set(windowOpen ? releasedIds : []),
    [windowOpen, releasedIds],
  );
  const refreshEvery = windowOpen ? RELEASE_REFRESH_MS : false;
  const venue = useVenueSeats(eventId, refreshEvery);
  const selection = useSeatSelection(eventId, {
    shown: venue.shownSeats,
    partial: venue.large,
    releasing,
    refreshEvery,
  });
  const hasSeats = venue.large || (venue.shownSeats?.length ?? 0) > 0;
  const session = useSession();
  const navigate = useNavigate();
  const stillHere = useIsMounted();
  const [maxPriceMinor, setMaxPriceMinor] = useState<number>();

  return (
    <section aria-labelledby="seats-heading" className="flex flex-col gap-3">
      <h2 id="seats-heading" className="text-xl font-semibold">
        Seats
      </h2>
      {selection.stillReleasing && (
        <Notice>Releasing your seats. They stay selected for a moment.</Notice>
      )}
      <div
        className={cn(
          'flex flex-col gap-4',
          hasSeats &&
            'lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr] lg:items-start',
        )}
      >
        {venue.visibleSeats && venue.visibleSeats.length > 0 && (
          <div className="lg:col-start-2 lg:row-start-1">
            <TicketFinder
              seats={venue.visibleSeats}
              oneSection={venue.large || venue.focus !== undefined}
              maxPriceMinor={maxPriceMinor}
              onMaxPriceChange={setMaxPriceMinor}
              onFound={selection.choose}
            />
          </div>
        )}
        <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <SeatMap
            venue={venue}
            selected={selection.selectedIds}
            onToggle={selection.toggle}
            maxPriceMinor={maxPriceMinor}
          />
        </div>
        {hasSeats && (
          <div className="lg:sticky lg:top-4 lg:col-start-2 lg:row-start-2 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
            <SelectionSummary
              selection={selection}
              action={
                session ? (
                  <ContinueButton
                    eventId={eventId}
                    seatIds={[...selection.selectedIds]}
                    onBooked={(booking) => {
                      selection.clear();
                      if (stillHere()) {
                        void navigate(`/bookings/${booking.id}`);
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
          </div>
        )}
      </div>
    </section>
  );
}
