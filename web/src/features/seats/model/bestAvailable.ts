import type { Seat } from '../api/seats';
import { layoutSeats } from './layout';

interface Wanted {
  quantity: number;
  maxPriceMinor?: number;
}

interface Block {
  seats: Seat[];
  price: number;
  row: number;
  offCentre: number;
}

function sideBySide(left: Seat, right: Seat): boolean {
  const gap = Number(right.number) - Number(left.number);
  return Number.isNaN(gap) || gap === 1;
}

function better(a: Block, b: Block): number {
  return a.price - b.price || a.row - b.row || a.offCentre - b.offCentre;
}

export function bestAvailable(
  seats: Seat[],
  { quantity, maxPriceMinor = Number.POSITIVE_INFINITY }: Wanted,
): Seat[] | null {
  let best: Block | null = null;
  for (const section of layoutSeats(seats)) {
    for (const [row, { cells }] of section.rows.entries()) {
      let run: Seat[] = [];
      for (const [column, seat] of cells.entries()) {
        const free =
          seat?.status === 'available' && seat.price_minor <= maxPriceMinor;
        if (!seat || !free) {
          run = [];
          continue;
        }
        const previous = run.at(-1);
        run = previous && sideBySide(previous, seat) ? [...run, seat] : [seat];
        if (run.length < quantity) {
          continue;
        }
        const chosen = run.slice(-quantity);
        const block = {
          seats: chosen,
          price: chosen.reduce((sum, each) => sum + each.price_minor, 0),
          row,
          offCentre: Math.abs(
            column - (quantity - 1) / 2 - (cells.length - 1) / 2,
          ),
        };
        if (!best || better(block, best) < 0) {
          best = block;
        }
      }
    }
  }
  return best?.seats ?? null;
}
