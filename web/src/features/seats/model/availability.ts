import type { Seat, Section } from '../api/seats';
import { compareNames } from './layout';

export function summarise(sections: Section[]) {
  const open = sections.filter((section) => section.available_seats > 0);
  return {
    available: sections.reduce((sum, each) => sum + each.available_seats, 0),
    total: sections.reduce((sum, each) => sum + each.total_seats, 0),
    fromMinor:
      open.length > 0
        ? Math.min(...open.map((section) => section.min_price_minor))
        : undefined,
  };
}

export function sectionsOf(seats: Seat[]): Section[] {
  const sections = new Map<string, Seat[]>();
  for (const seat of seats) {
    const inSection = sections.get(seat.section);
    if (inSection) {
      inSection.push(seat);
    } else {
      sections.set(seat.section, [seat]);
    }
  }
  return [...sections]
    .map(([name, inSection]) => {
      const free = inSection.filter((seat) => seat.status === 'available');
      const priced = free.length > 0 ? free : inSection;
      return {
        name,
        total_seats: inSection.length,
        available_seats: free.length,
        min_price_minor: Math.min(...priced.map((seat) => seat.price_minor)),
      };
    })
    .sort((a, b) => compareNames(a.name, b.name));
}

export interface PriceTier {
  fromMinor: number;
  toMinor: number;
}

export function priceTiers(prices: number[], most = 4): PriceTier[] {
  const distinct = [...new Set(prices)].sort((a, b) => a - b);
  const count = Math.min(most, distinct.length);
  return Array.from({ length: count }, (_, tier) => {
    const group = distinct.slice(
      Math.floor((tier * distinct.length) / count),
      Math.floor(((tier + 1) * distinct.length) / count),
    );
    return { fromMinor: group[0] ?? 0, toMinor: group.at(-1) ?? 0 };
  });
}
