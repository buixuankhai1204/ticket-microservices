import { useSearchParams } from 'react-router';
import { BookingsTable } from '@/features/booking-admin/components/BookingsTable';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUSES,
  readBookingStatus,
} from '@/features/booking-admin/model/booking';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';
import { ChipGroup } from '@/shared/ui/ChipGroup';

const STATUS_PARAM = 'booking_status';
const OFFSET_PARAM = 'booking_offset';

const options = [
  { value: 'all' as const, label: 'All' },
  ...BOOKING_STATUSES.map((status) => ({
    value: status,
    label: BOOKING_STATUS_LABELS[status],
  })),
];

export function EventBookings({ eventId }: { eventId: string }) {
  const [params, setParams] = useSearchParams();
  const [offset, setOffset] = useOffsetParam(OFFSET_PARAM);
  const status = readBookingStatus(params.get(STATUS_PARAM));

  const choose = (value: (typeof options)[number]['value']) =>
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(OFFSET_PARAM);
      if (value === 'all') {
        next.delete(STATUS_PARAM);
      } else {
        next.set(STATUS_PARAM, value);
      }
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <ChipGroup
        label="Booking status"
        value={status ?? 'all'}
        onChange={choose}
        options={options}
      />
      <BookingsTable
        filter={{ eventId, status, offset }}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
