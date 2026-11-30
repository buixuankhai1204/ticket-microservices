import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { testSeat } from '../testing/seat';
import { SeatGrid } from './SeatGrid';

describe('SeatGrid', () => {
  it('has one tab stop per section and moves between seats with arrows', async () => {
    render(
      <SeatGrid
        seats={[
          testSeat('A 1 1'),
          testSeat('A 1 2', { status: 'booked' }),
          testSeat('A 2 2'),
          testSeat('B 1 1'),
        ]}
      />,
    );
    const user = userEvent.setup();
    const seat = (name: string) =>
      screen.getByRole('button', { name: new RegExp(name) });

    await user.tab();
    expect(seat('A, row 1, seat 1')).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(seat('A, row 1, seat 2, .*booked')).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(seat('A, row 2, seat 2')).toHaveFocus();
    await user.tab();
    expect(seat('B, row 1, seat 1')).toHaveFocus();
    await user.tab({ shift: true });
    expect(seat('A, row 2, seat 2')).toHaveFocus();
  });
});
