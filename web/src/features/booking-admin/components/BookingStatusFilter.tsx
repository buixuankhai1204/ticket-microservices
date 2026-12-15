import { ChipGroup } from '@/shared/ui/ChipGroup';
import {
  BOOKING_STATUS_LABELS,
  BOOKING_STATUSES,
  type BookingStatus,
} from '../model/booking';

const options = [
  { value: 'all' as const, label: 'All' },
  ...BOOKING_STATUSES.map((status) => ({
    value: status,
    label: BOOKING_STATUS_LABELS[status],
  })),
];

interface BookingStatusFilterProps {
  value: BookingStatus | undefined;
  onChange: (status: BookingStatus | undefined) => void;
}

export function BookingStatusFilter({
  value,
  onChange,
}: BookingStatusFilterProps) {
  return (
    <ChipGroup
      label="Booking status"
      value={value ?? 'all'}
      onChange={(next) => onChange(next === 'all' ? undefined : next)}
      options={options}
    />
  );
}
