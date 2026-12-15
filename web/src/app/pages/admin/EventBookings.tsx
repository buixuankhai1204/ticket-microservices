import { useSearchParams } from 'react-router';
import { BookingStatusFilter } from '@/features/booking-admin/components/BookingStatusFilter';
import { BookingsTable } from '@/features/booking-admin/components/BookingsTable';
import {
  readBookingStatus,
  type BookingStatus,
} from '@/features/booking-admin/model/booking';
import { useOffsetParam } from '@/shared/lib/useOffsetParam';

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

  return (
    <div className="flex flex-col gap-4">
      <BookingStatusFilter value={status} onChange={choose} />
      <BookingsTable
        filter={{ eventId, status, offset }}
        sortParam={SORT_PARAM}
        onOffsetChange={setOffset}
      />
    </div>
  );
}
