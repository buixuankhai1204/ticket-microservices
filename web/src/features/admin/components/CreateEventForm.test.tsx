import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { CreateEventForm } from './CreateEventForm';

describe('CreateEventForm', () => {
  it('counts seats while typing, shows layout errors and creates once', async () => {
    const sent: unknown[] = [];
    server.use(
      http.post('*/api/v1/events', async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(
          { event: { id: 'event-9', name: 'Gala' }, seat_count: 11 },
          { status: 201 },
        );
      }),
    );
    const onCreated = vi.fn();
    const router = createMemoryRouter([
      { path: '/', element: <CreateEventForm onCreated={onCreated} /> },
    ]);
    renderWithClient(<RouterProvider router={router} />);
    const user = userEvent.setup();
    const type = (label: string, text: string) =>
      user.type(screen.getByLabelText(label), text);
    const submit = () =>
      user.dblClick(screen.getByRole('button', { name: 'Save as draft' }));

    await type('Name', 'Gala');
    await type('Venue', 'Hall');
    await type('Starts', '2027-01-01T19:00');
    await type('Ends', '2027-01-01T21:00');
    await type('Section name', 'Floor');
    await type('Rows', '3');
    await type('Seats per row', '4');
    await type('Price (USD)', '19.99');
    await user.click(screen.getByRole('button', { name: 'Add seat change' }));
    await user.selectOptions(screen.getByLabelText('Section'), 'Floor');
    await type('Section name', ' A');
    expect(screen.getByLabelText('Section')).toHaveValue('Floor A');
    await user.clear(screen.getByLabelText('Section name'));
    await type('Section name', 'Floor');
    expect(screen.getByLabelText('Section')).toHaveValue('Floor');
    await type('Row', '4');
    await type('Seat', '1');
    expect(screen.getByRole('status')).toHaveTextContent('12');

    await submit();
    expect(await screen.findByText('This section has 3 rows.')).toBeVisible();
    expect(sent).toEqual([]);

    await user.clear(screen.getByLabelText('Row'));
    await type('Row', '1');
    expect(screen.getByRole('status')).toHaveTextContent('11');
    await submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      layout: {
        sections: [
          { name: 'Floor', rows: 3, seats_per_row: 4, price_minor: 1999 },
        ],
        exceptions: [{ section: 'Floor', row: '1', number: '1', remove: true }],
      },
    });
  });
});
