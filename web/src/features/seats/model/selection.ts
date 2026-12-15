import type { Seat } from '../api/seats';

export const MAX_SELECTED_SEATS = 10;

export interface Selection {
  ids: string[];
  lost: Seat[];
  full: boolean;
}

export function selectionOf(ids: string[]): Selection {
  return { ids, lost: [], full: false };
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

export function dropTakenSeats(
  selection: Selection,
  known: ReadonlyMap<string, Seat>,
  complete: boolean,
  releasing: ReadonlySet<string> = new Set(),
): Selection {
  const taken = selection.ids.filter((id) => {
    const seat = known.get(id);
    if (!seat) {
      return complete;
    }
    if (seat.status === 'reserved' && releasing.has(id)) {
      return false;
    }
    return seat.status !== 'available';
  });
  if (taken.length === 0) {
    return selection;
  }
  return {
    ids: selection.ids.filter((id) => !taken.includes(id)),
    lost: [...selection.lost, ...taken.flatMap((id) => known.get(id) ?? [])],
    full: false,
  };
}
