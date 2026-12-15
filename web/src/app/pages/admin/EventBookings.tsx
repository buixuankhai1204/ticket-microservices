import { useSearchParams } from 'react-router';
import { BookingStatusFilter } from '@/features/booking-admin/components/BookingStatusFilter';
import { BookingsTable } from '@/features/booking-admin/components/BookingsTable';
import {
  BOOKING_STATUS_LABELS,
  readBookingStatus,
  type BookingStatus,
} from '@/features/booking-admin/model/booking';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import type { FilterChip } from '@/shared/ui/FilterChips';

const STATUS_PARAM = 'booking_status';
const OFFSET_PARAM = 'booking_offset';
const SORT_PARAM = 'booking_sort';

export function EventBookings({ eventId }: { eventId: string }) {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam(OFFSET_PARAM);
  const status = readBookingStatus(params.get(STATUS_PARAM));

  const choose = (value: BookingStatus | undefined) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(OFFSET_PARAM);
      if (value) {
        next.set(STATUS_PARAM, value);
      } else {
        next.delete(STATUS_PARAM);
      }
      return next;
    });

  const chips: FilterChip[] = status
    ? [
        {
          key: 'status',
          label: `Status: ${BOOKING_STATUS_LABELS[status]}`,
          onRemove: () => choose(undefined),
        },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <BookingStatusFilter value={status} onChange={choose} />
      <BookingsTable
        filter={{ eventId, status, offset }}
        chips={chips}
        sortParam={SORT_PARAM}
        onClearFilters={() => choose(undefined)}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
