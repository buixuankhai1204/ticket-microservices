import type { Seat } from '../api/seats';

export function testSeat(position: string, overrides?: unknown): Seat {
  const [section = '', row = '', number = ''] = position.split(' ');
  return {
    id: position,
    section,
    row,
    number,
    status: 'available',
    price_minor: 5000,
    ...(typeof overrides === 'object' ? overrides : {}),
  };
}
