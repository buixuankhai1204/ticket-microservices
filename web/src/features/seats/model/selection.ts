import type { Seat } from '../api/seats';

export const MAX_SELECTED_SEATS = 10;

export interface Selection {
  ids: string[];
  lostIds: string[];
  full: boolean;
}

export function selectionOf(ids: string[]): Selection {
  return { ids, lostIds: [], full: false };
}

export function toggleSeat(selection: Selection, seatId: string): Selection {
  if (selection.ids.includes(seatId)) {
    return selectionOf(selection.ids.filter((id) => id !== seatId));
  }
  if (selection.ids.length >= MAX_SELECTED_SEATS) {
    return { ...selection, full: true };
  }
  return selectionOf([...selection.ids, seatId]);
}

export function dropTakenSeats(selection: Selection, seats: Seat[]): Selection {
  const available = new Set(
    seats.filter((seat) => seat.status === 'available').map((seat) => seat.id),
  );
  const taken = selection.ids.filter((id) => !available.has(id));
  if (taken.length === 0) {
    return selection;
  }
  return {
    ids: selection.ids.filter((id) => available.has(id)),
    lostIds: [...selection.lostIds, ...taken],
    full: false,
  };
}
