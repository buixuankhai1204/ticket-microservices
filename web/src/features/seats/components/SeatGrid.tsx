import { memo, useMemo, useState, type KeyboardEvent } from 'react';
import { formatMoney } from '@/shared/lib/money';
import { cn } from '@/shared/ui/cn';
import type { Seat } from '../api/seats';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import {
  firstPosition,
  layoutSeats,
  moveFocus,
  type Position,
  type SeatSection,
} from '../model/layout';
import { seatLooks } from './seatLooks';

export interface SeatChoice {
  selected?: ReadonlySet<string>;
  onToggle?: (seatId: string) => void;
  maxPriceMinor?: number;
}

function SeatSectionGrid({
  section,
  selected,
  onToggle,
  maxPriceMinor,
}: SeatChoice & { section: SeatSection }) {
  const [focused, setFocused] = useState<Position>(() =>
    firstPosition(section.rows),
  );
  const tabStop = section.rows[focused.row]?.cells[focused.column]
    ? focused
    : firstPosition(section.rows);

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const next = moveFocus(section.rows, tabStop, event.key);
    if (!next) {
      return;
    }
    event.preventDefault();
    event.currentTarget
      .querySelector<HTMLElement>(
        `[data-position="${next.row}-${next.column}"]`,
      )
      ?.focus();
  };

  return (
    <div className="min-w-0 rounded-card border border-line bg-surface p-3">
      <h3 className="font-semibold break-words">{section.name}</h3>
      <div className="overflow-x-auto py-1">
        <table
          role="grid"
          aria-label={`Seats in ${section.name}`}
          className="border-separate border-spacing-1 text-caption"
          onKeyDown={onKeyDown}
        >
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Row</span>
              </th>
              {section.columns.map((column) => (
                <th key={column} scope="col" className="font-normal">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {section.rows.map((row, rowIndex) => (
              <tr key={row.label}>
                <th scope="row" className="pr-2 text-right font-semibold">
                  {row.label}
                </th>
                {row.cells.map((seat, column) => (
                  <td key={section.columns[column]}>
                    {seat && (
                      <SeatButton
                        seat={seat}
                        row={rowIndex}
                        column={column}
                        tabbable={
                          tabStop.row === rowIndex && tabStop.column === column
                        }
                        onFocusAt={setFocused}
                        selected={selected?.has(seat.id)}
                        overLimit={
                          maxPriceMinor !== undefined &&
                          seat.price_minor > maxPriceMinor
                        }
                        onToggle={onToggle}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface SeatButtonProps {
  seat: Seat;
  row: number;
  column: number;
  tabbable: boolean;
  onFocusAt: (position: Position) => void;
  selected?: boolean;
  overLimit: boolean;
  onToggle?: (seatId: string) => void;
}

const SeatButton = memo(function SeatButton({
  seat,
  row,
  column,
  tabbable,
  onFocusAt,
  selected = false,
  overLimit,
  onToggle,
}: SeatButtonProps) {
  const available = seat.status === 'available';
  const state = selected ? 'selected' : seat.status;
  const look = seatLooks[state];
  const price = formatMoney(seat.price_minor, SEAT_CURRENCY);
  const note = overLimit ? ', over your price limit' : '';
  const label = `${seat.section}, row ${seat.row}, seat ${seat.number}, ${price}, ${state}${note}`;

  return (
    <button
      type="button"
      data-position={`${row}-${column}`}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      title={label}
      aria-disabled={available ? undefined : true}
      aria-pressed={available && onToggle ? selected : undefined}
      onClick={() => {
        if (available) {
          onToggle?.(seat.id);
        }
      }}
      onFocus={() => onFocusAt({ row, column })}
      className={cn(
        'size-(--seat,2.25rem) rounded-control border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
        look.className,
        overLimit && !selected && 'opacity-30',
      )}
    >
      {look.mark ?? seat.number}
    </button>
  );
});

export function SeatGrid({ seats, ...choice }: SeatChoice & { seats: Seat[] }) {
  const sections = useMemo(() => layoutSeats(seats), [seats]);

  return (
    <div className="flex flex-col gap-3">
      {sections.map((section) => (
        <SeatSectionGrid key={section.name} section={section} {...choice} />
      ))}
    </div>
  );
}
