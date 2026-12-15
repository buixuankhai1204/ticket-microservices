import { hasStatus } from '@/shared/api/errors';
import { formatEventTime, parseTime } from '@/shared/lib/dates';
import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { useSortParam } from '@/shared/lib/useSortParam';
import { Badge } from '@/shared/ui/Badge';
import { Button } from '@/shared/ui/Button';
import { DataTable, type DataColumn } from '@/shared/ui/DataTable';
import { ErrorState } from '@/shared/ui/ErrorState';
import { FilterChips, type FilterChip } from '@/shared/ui/FilterChips';
import { NoAccess } from '@/shared/ui/NoAccess';
import { Pagination } from '@/shared/ui/Pagination';
import { RefreshError } from '@/shared/ui/RefreshError';
import {
  useAdminBookings,
  type AdminBookingsFilter,
} from '../api/adminBookings';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUS_TONES,
  type AdminBooking,
} from '../model/booking';

interface BookingsTableProps {
  filter: AdminBookingsFilter;
  chips?: readonly FilterChip[];
  sortParam?: string;
  onClearFilters?: () => void;
  onOffsetChange: (offset: number) => void;
  onSelect?: (bookingId: string) => void;
}

function bookingColumns(
  onSelect: BookingsTableProps['onSelect'],
): readonly DataColumn<AdminBooking>[] {
  return [
    {
      key: 'booking',
      header: 'Booking',
      className: 'min-w-40 break-all',
      csv: (booking) => booking.id,
      cell: (booking) =>
        onSelect ? (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => onSelect(booking.id)}
            className="min-h-10 text-left font-medium text-primary underline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {booking.id}
          </button>
        ) : (
          booking.id
        ),
    },
    {
      key: 'customer',
      header: 'Customer',
      className: 'min-w-40 break-all',
      csv: (booking) => booking.user_id,
      cell: (booking) => booking.user_id,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (booking) => BOOKING_STATUS_LABELS[booking.status],
      csv: (booking) => BOOKING_STATUS_LABELS[booking.status],
      cell: (booking) => (
        <Badge tone={BOOKING_STATUS_TONES[booking.status]}>
          {BOOKING_STATUS_LABELS[booking.status]}
        </Badge>
      ),
    },
    {
      key: 'seats',
      header: 'Seats',
      numeric: true,
      sortValue: (booking) => booking.seat_ids.length,
      csv: (booking) => booking.seat_ids.length,
      cell: (booking) => booking.seat_ids.length,
    },
    {
      key: 'total',
      header: 'Total',
      numeric: true,
      sortValue: (booking) => booking.total_minor,
      csv: (booking) => booking.total_minor,
      csvHeader: `Total (${SEAT_CURRENCY} minor units)`,
      cell: (booking) =>
        booking.total_minor === null
          ? '—'
          : formatMoney(booking.total_minor, SEAT_CURRENCY),
    },
    {
      key: 'created',
      header: 'Created',
      sortValue: (booking) => parseTime(booking.created_at),
      csv: (booking) => booking.created_at,
      cell: (booking) => formatEventTime(booking.created_at),
    },
    {
      key: 'checked_in',
      header: 'Checked in',
      sortValue: (booking) =>
        booking.checked_in_at ? parseTime(booking.checked_in_at) : null,
      csv: (booking) => booking.checked_in_at,
      cell: (booking) =>
        booking.checked_in_at ? formatEventTime(booking.checked_in_at) : '—',
    },
  ];
}

export function BookingsTable({
  filter,
  chips = [],
  sortParam,
  onClearFilters,
  onOffsetChange,
  onSelect,
}: BookingsTableProps) {
  const { data, error, isPending, isPlaceholderData, refetch } =
    useAdminBookings(filter);
  const [sort, setSort] = useSortParam(sortParam);

  if (hasStatus(error, 403)) {
    return <NoAccess />;
  }

  return (
    <div className="flex flex-col gap-4">
      <FilterChips
        chips={chips}
        total={data?.pagination.total}
        noun="booking"
      />
      {error && data && (
        <RefreshError
          what="The booking list"
          error={error}
          onRetry={() => refetch()}
        />
      )}
      <DataTable
        label="Bookings"
        columns={bookingColumns(onSelect)}
        rows={data?.data}
        rowKey={(booking) => booking.id}
        rowLabel={(booking) => `booking ${booking.id}`}
        loading={isPending || isPlaceholderData}
        error={
          error && !data ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : undefined
        }
        empty={
          chips.length > 0 ? (
            <div className="flex flex-col items-center gap-2">
              <p>No bookings match these filters.</p>
              {onClearFilters && (
                <Button variant="ghost" onClick={onClearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1">
              <p>No bookings to show.</p>
              <p>Bookings appear here once a customer books seats.</p>
            </div>
          )
        }
        sort={sort}
        onSortChange={setSort}
        exportName="bookings"
      />
      {data && <Pagination page={data.pagination} onChange={onOffsetChange} />}
    </div>
  );
}
