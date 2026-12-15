import { hasStatus } from '@/shared/api/errors';
import { formatEventTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Badge } from '@/shared/ui/Badge';
import { ErrorState } from '@/shared/ui/ErrorState';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import { Table, TableEmptyState, TableLoadingState } from '@/shared/ui/Table';
import {
  useAdminBookings,
  type AdminBookingsFilter,
} from '../api/adminBookings';
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_TONES } from '../model/booking';

const columns = [
  'Booking',
  'Customer',
  'Status',
  'Seats',
  'Total',
  'Created',
  'Checked in',
];

interface BookingsTableProps {
  filter: AdminBookingsFilter;
  onOffsetChange: (offset: number) => void;
  onSelect?: (bookingId: string) => void;
}

export function BookingsTable({
  filter,
  onOffsetChange,
  onSelect,
}: BookingsTableProps) {
  const { data, error, isPending, refetch } = useAdminBookings(filter);

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }

  return (
    <div className="flex flex-col gap-4">
      {error && data && (
        <RefreshError
          what="The booking list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      {error && !data && <ErrorState error={error} onRetry={() => refetch()} />}
      {(isPending || data) && (
        <Table label="Bookings" columns={columns}>
          {isPending && (
            <TableLoadingState
              columnCount={columns.length}
              label="Loading bookings"
            />
          )}
          {data?.data.length === 0 && (
            <TableEmptyState columnCount={columns.length}>
              {filter.status
                ? 'No bookings with this status.'
                : 'No bookings to show.'}
            </TableEmptyState>
          )}
          {data?.data.map((booking) => (
            <tr key={booking.id}>
              <td className="min-w-40 break-all">
                {onSelect ? (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={() => onSelect(booking.id)}
                    className="min-h-10 text-left font-medium text-indigo-800 underline focus-visible:outline-2 focus-visible:outline-indigo-700"
                  >
                    {booking.id}
                  </button>
                ) : (
                  booking.id
                )}
              </td>
              <td className="min-w-40 break-all">{booking.user_id}</td>
              <td>
                <Badge tone={BOOKING_STATUS_TONES[booking.status]}>
                  {BOOKING_STATUS_LABELS[booking.status]}
                </Badge>
              </td>
              <td className="text-right tabular-nums">
                {booking.seat_ids.length}
              </td>
              <td className="text-right tabular-nums">
                {booking.total_minor === null
                  ? '—'
                  : formatMoney(booking.total_minor, SEAT_CURRENCY)}
              </td>
              <td>{formatEventTime(booking.created_at)}</td>
              <td>
                {booking.checked_in_at
                  ? formatEventTime(booking.checked_in_at)
                  : '—'}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {data && <Pagination page={data.pagination} onChange={onOffsetChange} />}
    </div>
  );
}
