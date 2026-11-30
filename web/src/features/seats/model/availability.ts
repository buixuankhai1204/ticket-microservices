import type { Section } from '../api/seats';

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
