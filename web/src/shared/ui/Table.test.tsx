import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Table, TableEmptyState, TableLoadingState } from './Table';

describe('table states', () => {
  it('renders empty and loading content across the table columns', () => {
    const { rerender } = render(
      <table>
        <tbody>
          <TableEmptyState columnCount={3}>No events found</TableEmptyState>
        </tbody>
      </table>,
    );

    expect(screen.getByText('No events found').closest('td')).toHaveAttribute(
      'colspan',
      '3',
    );

    rerender(
      <table>
        <tbody>
          <TableLoadingState columnCount={3} label="Loading events" rows={2} />
        </tbody>
      </table>,
    );

    expect(screen.getByLabelText('Loading events')).toBeInTheDocument();
    expect(
      screen.getByLabelText('Loading events').closest('td'),
    ).toHaveAttribute('colspan', '3');
    expect(screen.getByLabelText('Loading events').children).toHaveLength(2);
  });

  it('keeps state primitives inside the accessible table shell', () => {
    render(
      <Table label="Events" columns={['Name', 'Status']}>
        <TableEmptyState columnCount={2}>No events</TableEmptyState>
      </Table>,
    );

    expect(screen.getByRole('table', { name: 'Events' })).toBeInTheDocument();
    expect(screen.getByText('No events')).toBeInTheDocument();
  });
});
