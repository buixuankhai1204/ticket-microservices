import { Link } from 'react-router';
import { hasStatus, isOutcomeUnknown } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { RefreshError } from '@/shared/ui/RefreshError';
import { SidePanel } from '@/shared/ui/SidePanel';
import { LoadingState } from '@/shared/ui/Skeleton';
import { useToast } from '@/shared/ui/toast';
import { useAdminBooking } from '../api/adminBookings';
import { useCheckInBooking } from '../api/checkIn';
import { useCustomer } from '../api/customer';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUS_TONES,
  type AdminBooking,
} from '../model/booking';
import { refusalReason } from '../model/checkIn';
import { bookingTimeline } from '../model/timeline';
import { CancelBookingDialog } from './CancelBookingDialog';

function CustomerEmail({ userId }: { userId: string }) {
  const { data, error, refetch } = useCustomer(userId);

  if (data) {
    return data.email;
  }
  if (hasStatus(error, 403) || hasStatus(error, 404)) {
    return 'Email hidden';
  }
  if (error) {
    return (
      <span className="flex flex-wrap items-center gap-2">
        Email could not be loaded.
        <Button variant="ghost" onClick={() => refetch()}>
          Retry email
        </Button>
      </span>
    );
  }
  return 'Loading the email…';
}

function money(minor: number | null): string {
  return minor === null ? '—' : formatMoney(minor, SEAT_CURRENCY);
}

function describeDiscount(discount: AdminBooking['discount']): string {
  if (!discount) {
    return 'None';
  }
  const stars = `${discount.stars} ${discount.stars === 1 ? 'star' : 'stars'}`;
  if (discount.status === 'applied') {
    return `${money(discount.discount_minor)} for ${stars}`;
  }
  return discount.status === 'pending'
    ? `Waiting for ${stars}`
    : `Refused for ${stars}`;
}

function Summary({ booking }: { booking: AdminBooking }) {
  return (
    <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1 text-small break-words">
      <dt className="font-semibold">Customer</dt>
      <dd>
        <CustomerEmail userId={booking.user_id} />
      </dd>
      <dt className="font-semibold">Customer ID</dt>
      <dd className="break-all">{booking.user_id}</dd>
      <dt className="font-semibold">Event</dt>
      <dd className="break-all">
        <Link
          to={`/admin/events/${encodeURIComponent(booking.event_id)}`}
          className="font-medium underline"
        >
          {booking.event_id}
        </Link>
      </dd>
      <dt className="font-semibold">Seats</dt>
      <dd>
        {booking.seat_ids.length}
        <ul className="break-all text-ink-muted">
          {booking.seat_ids.map((seatId) => (
            <li key={seatId}>{seatId}</li>
          ))}
        </ul>
      </dd>
      <dt className="font-semibold">Subtotal</dt>
      <dd className="tabular-nums">{money(booking.subtotal_minor)}</dd>
      <dt className="font-semibold">Discount</dt>
      <dd className="tabular-nums">{describeDiscount(booking.discount)}</dd>
      <dt className="font-semibold">Total</dt>
      <dd className="tabular-nums">{money(booking.total_minor)}</dd>
    </dl>
  );
}

function Timeline({ booking }: { booking: AdminBooking }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-semibold">Timeline</h3>
      <ol aria-label="Timeline" className="flex flex-col gap-3">
        {bookingTimeline(booking).map(({ label, at, details }) => (
          <li
            key={label}
            className="border-l-2 border-line-strong py-1 pl-4 text-small"
          >
            <p className="font-semibold">{label}</p>
            {at && (
              <p className="text-ink-muted">
                <time dateTime={at}>{formatEventTime(at)}</time>
              </p>
            )}
            {details.map((detail) => (
              <p key={detail} className="break-words">
                {detail}
              </p>
            ))}
          </li>
        ))}
      </ol>
    </section>
  );
}

function checkInFailure(error: unknown): string | undefined {
  const reason = refusalReason(error);
  if (reason) {
    return reason;
  }
  return isOutcomeUnknown(error)
    ? 'We could not confirm the check-in. Check the booking before you try again.'
    : undefined;
}

function CheckInAction({ booking }: { booking: AdminBooking }) {
  const toast = useToast();
  const checkIn = useCheckInBooking(booking.id, booking.event_id);
  const allowed = booking.status === 'confirmed' && !booking.checked_in_at;

  return (
    <div className="flex flex-col items-start gap-2">
      {checkIn.error &&
        (hasStatus(checkIn.error, 403) ? (
          <NoAccess />
        ) : (
          <ErrorState
            error={checkIn.error}
            message={checkInFailure(checkIn.error)}
          />
        ))}
      {allowed && (
        <Button
          disabled={checkIn.isPending}
          onClick={() =>
            checkIn.mutate(undefined, {
              onSuccess: () => toast('Booking checked in.'),
            })
          }
        >
          {checkIn.isPending ? 'Checking in…' : 'Check in'}
        </Button>
      )}
    </div>
  );
}

function BookingDetails({ bookingId }: { bookingId: string }) {
  const { data, error, refetch } = useAdminBooking(bookingId);

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }
  if (hasStatus(error, 404)) {
    return <EmptyState title="No booking with this id." />;
  }
  if (!data) {
    return error ? (
      <ErrorState error={error} onRetry={() => refetch()} />
    ) : (
      <LoadingState label="Loading the booking" />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <RefreshError
          what="The booking"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <div className="flex flex-col items-start gap-1">
        <code className="text-small break-all">{data.id}</code>
        <Badge tone={BOOKING_STATUS_TONES[data.status]}>
          {BOOKING_STATUS_LABELS[data.status]}
        </Badge>
      </div>
      <Summary booking={data} />
      <Timeline booking={data} />
      <CheckInAction booking={data} />
      <CancelBookingDialog
        bookingId={data.id}
        allowed={data.status !== 'cancelled'}
      />
    </div>
  );
}

interface BookingPanelProps {
  bookingId: string | undefined;
  onClose: () => void;
}

export function BookingPanel({ bookingId, onClose }: BookingPanelProps) {
  return (
    <SidePanel open={bookingId !== undefined} title="Booking" onClose={onClose}>
      {bookingId && <BookingDetails key={bookingId} bookingId={bookingId} />}
    </SidePanel>
  );
}
