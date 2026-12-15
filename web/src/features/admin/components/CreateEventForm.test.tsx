import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { renderWithClient } from '@/shared/testing/renderWithClient';
import { server } from '@/shared/testing/server';
import { CreateEventForm } from './CreateEventForm';

function setup() {
  const sent: unknown[] = [];
  const onCreated = vi.fn();
  const router = createMemoryRouter([
    { path: '/', element: <CreateEventForm onCreated={onCreated} /> },
  ]);
  renderWithClient(<RouterProvider router={router} />);
  const user = userEvent.setup();
  const type = (label: string, text: string) =>
    user.type(screen.getByLabelText(label), text);
  const press = (name: string) =>
    user.click(screen.getByRole('button', { name }));
  const step = () => screen.getByRole('heading', { level: 2 }).textContent;
  return { sent, onCreated, user, type, press, step };
}

async function throughBasics({ type, press }: ReturnType<typeof setup>) {
  await type('Name', 'Gala');
  await type('Venue', 'Hall');
  await press('Next');
}

async function throughSchedule({ type, press }: ReturnType<typeof setup>) {
  await type('Starts', '2027-01-01T19:00');
  await type('Ends', '2027-01-01T21:00');
  await press('Next');
}

describe('CreateEventForm wizard', () => {
  it('blocks Next on an invalid step and keeps the entries when going back', async () => {
    const wizard = setup();
    const { type, press, step } = wizard;

    await press('Next');
    expect(await screen.findByText('Enter a name.')).toBeVisible();
    expect(step()).toBe('Basics');

    await throughBasics(wizard);
    expect(step()).toBe('Schedule');
    await type('Starts', '2027-01-01T19:00');
    await type('Ends', '2027-01-01T18:00');
    await press('Next');
    expect(
      await screen.findByText('The end must be after the start.'),
    ).toBeVisible();
    expect(step()).toBe('Schedule');

    await wizard.user.clear(screen.getByLabelText('Ends'));
    await type('Ends', '2027-01-01T21:00');
    await press('Next');
    expect(step()).toBe('Seating');
    await type('Section name', 'Floor');

    await press('Back');
    expect(step()).toBe('Schedule');
    expect(screen.getByLabelText('Starts')).toHaveValue('2027-01-01T19:00');
    expect(screen.getByLabelText('Ends')).toHaveValue('2027-01-01T21:00');
    await press('Back');
    expect(screen.getByLabelText('Name')).toHaveValue('Gala');
    expect(screen.getByLabelText('Venue')).toHaveValue('Hall');
    await press('Next');
    await press('Next');
    expect(screen.getByLabelText('Section name')).toHaveValue('Floor');
  });

  it('counts seats, checks the layout on Seating, reviews and creates once', async () => {
    const wizard = setup();
    const { sent, onCreated, user, type, press, step } = wizard;
    server.use(
      http.post('*/api/v1/events', async ({ request }) => {
        sent.push(await request.json());
        return HttpResponse.json(
          { event: { id: 'event-9', name: 'Gala' }, seat_count: 11 },
          { status: 201 },
        );
      }),
    );

    await throughBasics(wizard);
    await throughSchedule(wizard);
    expect(step()).toBe('Seating');
    await type('Section name', 'Floor');
    await type('Rows', '3');
    await type('Seats per row', '4');
    await type('Price (USD)', '19.99');
    await press('Add seat change');
    await user.selectOptions(screen.getByLabelText('Section'), 'Floor');
    await type('Section name', ' A');
    expect(screen.getByLabelText('Section')).toHaveValue('Floor A');
    await user.clear(screen.getByLabelText('Section name'));
    await type('Section name', 'Floor');
    expect(screen.getByLabelText('Section')).toHaveValue('Floor');
    await type('Row', '4');
    await type('Seat', '1');
    expect(screen.getByRole('status')).toHaveTextContent('12');

    await press('Next');
    expect(await screen.findByText('This section has 3 rows.')).toBeVisible();
    expect(step()).toBe('Seating');

    await user.clear(screen.getByLabelText('Row'));
    await type('Row', '1');
    expect(screen.getByRole('status')).toHaveTextContent('11');
    await press('Next');

    expect(step()).toBe('Review');
    expect(screen.getByRole('status')).toHaveTextContent('11');
    expect(screen.getByText(/Floor: 3 rows of 4 seats at/)).toBeVisible();
    await user.dblClick(screen.getByRole('button', { name: 'Save as draft' }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledOnce());
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      status: 'draft',
      layout: {
        sections: [
          { name: 'Floor', rows: 3, seats_per_row: 4, price_minor: 1999 },
        ],
        exceptions: [{ section: 'Floor', row: '1', number: '1', remove: true }],
      },
    });
  });

  it('returns to the step the service rejected and keeps every entry', async () => {
    const wizard = setup();
    const { type, press, step } = wizard;
    server.use(
      http.post('*/api/v1/events', () =>
        HttpResponse.json({ error: 'invalid seat layout' }, { status: 400 }),
      ),
    );

    await throughBasics(wizard);
    await throughSchedule(wizard);
    await type('Section name', 'Floor');
    await type('Rows', '3');
    await type('Seats per row', '4');
    await type('Price (USD)', '19.99');
    await press('Next');
    await press('Save as draft');

    expect(
      await screen.findByText(/The service did not accept this event/),
    ).toBeVisible();
    expect(screen.getByText('Invalid seat layout.')).toBeVisible();
    expect(step()).toBe('Seating');
    expect(screen.getByLabelText('Section name')).toHaveValue('Floor');
    await press('Back');
    expect(screen.getByLabelText('Starts')).toHaveValue('2027-01-01T19:00');
    await press('Next');
    expect(step()).toBe('Seating');

    await press('Next');
    expect(step()).toBe('Review');
    expect(screen.queryByText('Invalid seat layout.')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/The service did not accept this event/),
    ).not.toBeInTheDocument();
  });
});
