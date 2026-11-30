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
    className: 'border-indigo-700 bg-white text-indigo-900 hover:bg-indigo-50',
  },
  selected: {
    name: 'Selected',
    mark: '✓',
    className: 'border-indigo-900 bg-indigo-700 font-bold text-white',
  },
  reserved: {
    name: 'Reserved',
    mark: 'R',
    className:
      'cursor-not-allowed border-dashed border-amber-700 bg-amber-100 text-amber-900',
  },
  booked: {
    name: 'Booked',
    mark: '✕',
    className:
      'cursor-not-allowed border-slate-400 bg-slate-200 text-slate-700',
  },
};
