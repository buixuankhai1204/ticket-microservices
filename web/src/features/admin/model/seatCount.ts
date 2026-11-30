export interface SectionDraft {
  name: string;
  rows: string;
  seatsPerRow: string;
}

export interface ExceptionDraft {
  section: string;
  row: string;
  number: string;
  change: 'remove' | 'price';
}

export function wholeNumber(text: string): number {
  return /^\d+$/.test(text.trim()) ? Number(text) : 0;
}

export function countSeats(
  sections: SectionDraft[],
  exceptions: ExceptionDraft[],
): number {
  const sizes = new Map(
    sections.map((section) => [
      section.name.trim(),
      {
        rows: wholeNumber(section.rows),
        seatsPerRow: wholeNumber(section.seatsPerRow),
      },
    ]),
  );
  const gross = sections.reduce(
    (sum, section) =>
      sum + wholeNumber(section.rows) * wholeNumber(section.seatsPerRow),
    0,
  );

  const removed = new Set<string>();
  for (const exception of exceptions) {
    const size = sizes.get(exception.section.trim());
    const row = wholeNumber(exception.row);
    const number = wholeNumber(exception.number);
    const exists =
      size !== undefined &&
      row >= 1 &&
      row <= size.rows &&
      number >= 1 &&
      number <= size.seatsPerRow;
    if (exception.change === 'remove' && exists) {
      removed.add(JSON.stringify([exception.section.trim(), row, number]));
    }
  }
  return gross - removed.size;
}
