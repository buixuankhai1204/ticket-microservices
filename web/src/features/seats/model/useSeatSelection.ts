import { useEffect, useState } from 'react';
import { z } from 'zod';
import type { Seat } from '../api/seats';
import {
  dropTakenSeats,
  MAX_SELECTED_SEATS,
  selectionOf,
  toggleSeat,
} from './selection';

const storedIds = z.array(z.string()).max(MAX_SELECTED_SEATS);

const storageKey = (eventId: string) => `tickets.selection.${eventId}`;

function load(eventId: string): string[] {
  try {
    const stored = sessionStorage.getItem(storageKey(eventId)) ?? '[]';
    return storedIds.safeParse(JSON.parse(stored)).data ?? [];
  } catch {
    return [];
  }
}

export function useSeatSelection(eventId: string, seats: Seat[] | undefined) {
  const [selection, setSelection] = useState(() => selectionOf(load(eventId)));

  if (seats) {
    const current = dropTakenSeats(selection, seats);
    if (current !== selection) {
      setSelection(current);
    }
  }

  useEffect(() => {
    sessionStorage.setItem(storageKey(eventId), JSON.stringify(selection.ids));
  }, [eventId, selection.ids]);

  const find = (ids: string[]) =>
    seats?.filter((seat) => ids.includes(seat.id)) ?? [];

  return {
    selectedIds: new Set(selection.ids),
    selectedSeats: find(selection.ids),
    lostSeats: find(selection.lostIds),
    full: selection.full,
    toggle: (seatId: string) =>
      setSelection((current) => toggleSeat(current, seatId)),
    clear: () => setSelection(selectionOf([])),
  };
}

export type SeatSelection = ReturnType<typeof useSeatSelection>;
