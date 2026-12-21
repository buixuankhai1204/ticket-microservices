import type { Seat } from '../api/seats';

interface SeatLook {
  name: string;
  mark: string | null;
  className: string;
}

export const seatLooks: Record<Seat['status'] | 'selected', SeatLook> = {
  available: {
    name: 'Available',
    mark: null,
    className: 'border-primary bg-surface text-ink hover:bg-primary-soft',
  },
  selected: {
    name: 'Selected',
    mark: '✓',
    className: 'border-primary-hover bg-primary font-bold text-on-primary',
  },
  reserved: {
    name: 'Reserved',
    mark: 'R',
    className:
      'cursor-not-allowed border-dashed border-warning bg-warning-soft text-warning-ink',
  },
  booked: {
    name: 'Booked',
    mark: '✕',
    className: 'cursor-not-allowed border-line-strong bg-line text-ink-muted',
  },
};
