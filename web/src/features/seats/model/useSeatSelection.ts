import { useCallback, useEffect, useState } from 'react';
import { z } from 'zod';
import { savedChoiceKey } from '@/shared/session/savedChoices';
import { useSeatsByIds, type RefreshEvery, type Seat } from '../api/seats';
import { compareSeats } from './layout';
import {
  dropTakenSeats,
  MAX_SELECTED_SEATS,
  selectionOf,
  toggleSeat,
} from './selection';

const NOT_RELEASING: ReadonlySet<string> = new Set();

const storedIds = z.array(z.string()).max(MAX_SELECTED_SEATS);

function load(eventId: string): string[] {
  try {
    const stored = sessionStorage.getItem(savedChoiceKey(eventId)) ?? '[]';
    return storedIds.safeParse(JSON.parse(stored)).data ?? [];
  } catch {
    return [];
  }
}

interface SeatSource {
  shown: Seat[] | undefined;
  partial: boolean;
  releasing?: ReadonlySet<string>;
  refreshEvery?: RefreshEvery;
}

export function useSeatSelection(
  eventId: string,
  {
    shown,
    partial,
    releasing = NOT_RELEASING,
    refreshEvery = false,
  }: SeatSource,
) {
  const [selection, setSelection] = useState(() => selectionOf(load(eventId)));
  const lookup = useSeatsByIds(
    eventId,
    partial ? selection.ids : [],
    refreshEvery,
  );
  const known = new Map(
    [...(lookup.data ?? []), ...(shown ?? [])].map((seat) => [seat.id, seat]),
  );
  const complete = partial
    ? lookup.data !== undefined && !lookup.isPlaceholderData
    : shown !== undefined;

  const current = dropTakenSeats(selection, known, complete, releasing);
  if (current !== selection) {
    setSelection(current);
  }

  useEffect(() => {
    if (selection.ids.length > 0) {
      sessionStorage.setItem(
        savedChoiceKey(eventId),
        JSON.stringify(selection.ids),
      );
    } else {
      sessionStorage.removeItem(savedChoiceKey(eventId));
    }
  }, [eventId, selection.ids]);

  const toggle = useCallback(
    (seatId: string) =>
      setSelection((previous) => toggleSeat(previous, seatId)),
    [],
  );

  return {
    selectedIds: new Set(selection.ids),
    selectedSeats: selection.ids
      .flatMap((id) => known.get(id) ?? [])
      .sort(compareSeats),
    stillReleasing: selection.ids.some(
      (id) => releasing.has(id) && known.get(id)?.status === 'reserved',
    ),
    lostSeats: selection.lost,
    full: selection.full,
    error: lookup.error,
    retry: () => void lookup.refetch(),
    toggle,
    choose: (seatIds: string[]) =>
      setSelection(selectionOf(seatIds.slice(0, MAX_SELECTED_SEATS))),
    clear: () => {
      sessionStorage.removeItem(savedChoiceKey(eventId));
      setSelection(selectionOf([]));
    },
  };
}

export type SeatSelection = ReturnType<typeof useSeatSelection>;
