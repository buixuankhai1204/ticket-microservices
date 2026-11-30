import { useState, type KeyboardEvent } from 'react';
import { formatMoney } from '@/shared/lib/money';
import { cn } from '@/shared/ui/cn';
import type { Seat } from '../api/seats';
import { SEAT_CURRENCY } from '../model/currency';
import {
  firstPosition,
  layoutSeats,
  moveFocus,
  type Position,
  type SeatSection,
} from '../model/layout';
import { seatLooks } from './seatLooks';

function SeatSectionGrid({ section }: { section: SeatSection }) {
  const [focused, setFocused] = useState<Position>(() =>
    firstPosition(section.rows),
  );
  const tabStop = section.rows[focused.row]?.cells[focused.column]
    ? focused
    : firstPosition(section.rows);

  const onKeyDown = (event: KeyboardEvent<HTMLTableElement>) => {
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
    <div className="min-w-0 rounded-lg border border-slate-200 bg-white p-3">
      <h3 className="font-semibold break-words">{section.name}</h3>
      <div className="overflow-x-auto py-1">
        <table
          role="grid"
          aria-label={`Seats in ${section.name}`}
          className="border-separate border-spacing-1 text-xs"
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
                        position={`${rowIndex}-${column}`}
                        tabbable={
                          tabStop.row === rowIndex && tabStop.column === column
                        }
                        onFocus={() => setFocused({ row: rowIndex, column })}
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
  position: string;
  tabbable: boolean;
  onFocus: () => void;
}

function SeatButton({ seat, position, tabbable, onFocus }: SeatButtonProps) {
  const look = seatLooks[seat.status];
  const price = formatMoney(seat.price_minor, SEAT_CURRENCY);
  const label = `${seat.section}, row ${seat.row}, seat ${seat.number}, ${price}, ${seat.status}`;

  return (
    <button
      type="button"
      data-position={position}
      tabIndex={tabbable ? 0 : -1}
      aria-label={label}
      title={label}
      aria-disabled={seat.status === 'available' ? undefined : true}
      onFocus={onFocus}
      className={cn(
        'size-9 rounded border focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-slate-900',
        look.className,
      )}
    >
      {look.mark ?? seat.number}
    </button>
  );
}

export function SeatGrid({ seats }: { seats: Seat[] }) {
  return (
    <div className="flex flex-col gap-3">
      {layoutSeats(seats).map((section) => (
        <SeatSectionGrid key={section.name} section={section} />
      ))}
    </div>
  );
}
