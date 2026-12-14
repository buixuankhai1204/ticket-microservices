import { formatMoney } from '@/shared/lib/money';
import { SEAT_CURRENCY } from '@/shared/lib/seatCurrency';
import { Table, TableEmptyState } from '@/shared/ui/Table';
import type { EventSummary, SeatTotals } from '../model/summary';

const columns = [
  'Section',
  'Capacity',
  'Available',
  'Reserved',
  'Booked',
  'Booked value',
];

function Row({ name, seats }: { name: string; seats: SeatTotals }) {
  return (
    <tr className="last:font-semibold">
      <td className="min-w-24 break-words">{name}</td>
      <td>{seats.capacity}</td>
      <td>{seats.available}</td>
      <td>{seats.reserved}</td>
      <td>{seats.booked}</td>
      <td>{formatMoney(seats.booked_value_minor, SEAT_CURRENCY)}</td>
    </tr>
  );
}

export function SectionSummary({ summary }: { summary: EventSummary }) {
  return (
    <div className="tabular-nums [&_td:not(:first-child)]:text-right [&_th:not(:first-child)]:text-right">
      <Table label="Sections" columns={columns}>
        {summary.sections.length === 0 ? (
          <TableEmptyState columnCount={columns.length}>
            This event has no sections.
          </TableEmptyState>
        ) : (
          <>
            {summary.sections.map((section) => (
              <Row key={section.name} name={section.name} seats={section} />
            ))}
            <Row name="Total" seats={summary.totals} />
          </>
        )}
      </Table>
    </div>
  );
}
