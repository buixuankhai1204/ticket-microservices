import { useState } from 'react';
import {
  type RefreshEvery,
  useSeatMap,
  useSections,
  useSectionSeats,
  type Section,
} from '../api/seats';
import { compareNames } from './layout';

function inOrder(sections: Section[]): Section[] {
  return sections.toSorted((a, b) => compareNames(a.name, b.name));
}

export function useVenueSeats(
  eventId: string,
  refreshEvery: RefreshEvery = false,
) {
  const map = useSeatMap(eventId, refreshEvery);
  const large = map.data?.seats === null;
  const sections = useSections(eventId, large);
  const ordered = sections.data && inOrder(sections.data);
  const [chosen, setChosen] = useState<string>();
  const opening =
    ordered?.find((section) => section.available_seats > 0) ?? ordered?.[0];
  if (large && chosen === undefined && opening) {
    setChosen(opening.name);
  }
  const section = large ? (chosen ?? opening?.name) : undefined;
  const sectionSeats = useSectionSeats(eventId, section, refreshEvery);
  const [focus, setFocus] = useState<string>();
  const shownSeats =
    (large ? sectionSeats.data?.seats : map.data?.seats) ?? undefined;

  return {
    map,
    large,
    sections,
    orderedSections: ordered,
    section,
    chooseSection: setChosen,
    sectionSeats,
    shownSeats,
    focus,
    setFocus,
    visibleSeats: focus
      ? shownSeats?.filter((seat) => seat.section === focus)
      : shownSeats,
  };
}

export type VenueSeats = ReturnType<typeof useVenueSeats>;
