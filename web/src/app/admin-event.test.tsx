import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/shared/session/sessionStore';
import { server } from '@/shared/testing/server';
import { TEST_USER_ID, testToken } from '@/shared/testing/token';
import { renderApp } from './testing/renderApp';

const jazzNight = {
  id: 'event-1',
  name: 'Jazz night',
  description: '',
  venue: 'Main hall',
  starts_at: '2020-07-01T18:00:30Z',
  ends_at: '2099-07-01T21:00:30Z',
  created_at: '2020-06-01T12:00:00Z',
  cancel_reason: null,
};

function detail(status: string, endsAt = jazzNight.ends_at) {
  return HttpResponse.json({
    event: { ...jazzNight, ends_at: endsAt, status },
    status,
    cancel_reason: null,
    status_changed_at: null,
  });
}

const seatSummary = {
  sections: [
    {
      name: 'Floor',
      capacity: 60,
      available: 30,
      reserved: 1,
      booked: 29,
      booked_value_minor: 145000,
    },
    {
      name: 'Balcony',
      capacity: 40,
      available: 40,
      reserved: 0,
      booked: 0,
      booked_value_minor: 0,
    },
  ],
  totals: {
    capacity: 100,
    available: 70,
    reserved: 1,
    booked: 29,
    booked_value_minor: 145000,
  },
};

const bookingSummary = {
  by_status: { pending: 1, held: 0, confirmed: 12, cancelled: 2 },
  confirmed_seats: 29,
  ticket_value_minor: 145000,
  discount_minor: 5000,
  net_minor: 140000,
  checked_in_bookings: 3,
  checked_in_seats: 7,
  open_bookings: 13,
};

function change(
  id: string,
  action: string,
  from: string | null,
  to: string | null,
  changed: string[] = [],
) {
  return {
    id,
    action,
    actor_id: 'admin-7',
    from_status: from,
    to_status: to,
    reason: null,
    changed_fields: changed,
    occurred_at: '2030-06-01T12:00:00Z',
  };
}

function historyPage(
  data: ReturnType<typeof change>[],
  offset = 0,
  total = data.length,
) {
  return HttpResponse.json({
    data,
    pagination: { limit: 20, offset, total, has_more: offset + 20 < total },
  });
}

function booking(id: string, status: string, checkedInAt: string | null) {
  const priced = status !== 'pending';
  return {
    id,
    user_id: `customer-of-${id}`,
    event_id: 'event-1',
    seat_ids: ['seat-1', 'seat-2'],
    status,
    failure_reason: null,
    hold_expires_at: null,
    subtotal_minor: priced ? 5000 : null,
    total_minor: priced ? 4500 : null,
    discount: null,
    created_at: '2030-06-01T12:00:00Z',
    updated_at: '2030-06-01T12:00:00Z',
    cancelled_by: null,
    cancel_note: null,
    checked_in_at: checkedInAt,
    checked_in_by: checkedInAt && 'admin-7',
  };
}

const press = async (name: string) =>
  userEvent.click(await screen.findByRole('button', { name }));

describe('admin event page', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
      http.get('*/api/v1/admin/events/event-1/summary', () =>
        HttpResponse.json(seatSummary),
      ),
      http.get('*/api/v1/admin/events/event-1/history', () => historyPage([])),
      http.get('*/api/v1/admin/bookings/summary', () =>
        HttpResponse.json(bookingSummary),
      ),
    );
  });

  it('opens on the figures and the sections of the event', async () => {
    let asked: string | null = null;
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail('on_sale')),
      http.get('*/api/v1/admin/bookings/summary', ({ request }) => {
        asked = new URL(request.url).searchParams.get('event_id');
        return HttpResponse.json(bookingSummary);
      }),
    );
    renderApp('/admin/events/event-1');

    const figure = async (label: string) =>
      (await screen.findByText(label)).nextElementSibling;
    expect(await screen.findByText('29%')).toBeVisible();
    expect(screen.getByText('29 / 100')).toBeVisible();
    expect(await figure('Ticket value')).toHaveTextContent('1,450.00');
    expect(await figure('Discounts')).toHaveTextContent('50.00');
    expect(await figure('Net value')).toHaveTextContent('1,400.00');
    expect(await figure('Checked in of confirmed seats')).toHaveTextContent(
      '7 of 29',
    );
    expect(asked).toBe('event-1');
    const rows = within(screen.getByRole('table', { name: 'Sections' }))
      .getAllByRole('row')
      .map((row) => row.textContent);
    expect(rows).toEqual([
      expect.stringContaining('Booked value'),
      expect.stringMatching(/^Floor6030129.*1,450\.00$/),
      expect.stringMatching(/^Balcony404000.*0\.00$/),
      expect.stringMatching(/^Total10070129.*1,450\.00$/),
    ]);
  });

  it('lists the history newest first, pages it and adds a new change', async () => {
    let status = 'on_sale';
    const changes = [
      change('c2', 'updated', null, null, ['venue', 'starts_at']),
      change('c1', 'published', 'draft', 'on_sale'),
    ];
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.get('*/api/v1/admin/events/event-1/history', ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        return offset === 0
          ? historyPage(changes, 0, 21)
          : historyPage([change('c0', 'created', null, 'draft')], offset, 21);
      }),
      http.post('*/api/v1/admin/events/event-1/pause', () => {
        status = 'paused';
        changes.unshift(change('c3', 'paused', 'on_sale', 'paused'));
        return HttpResponse.json({ status });
      }),
    );
    const { router } = renderApp('/admin/events/event-1?tab=history');
    const user = userEvent.setup();
    const entries = () =>
      within(screen.getByRole('list', { name: 'History' })).getAllByRole(
        'listitem',
      );

    await screen.findByRole('list', { name: 'History' });
    expect(entries()).toHaveLength(2);
    expect(entries()[0]).toHaveTextContent('Changed: venue, start');
    expect(entries()[0]).toHaveTextContent('by admin admin-7');
    expect(entries()[1]).toHaveTextContent('Status: Draft to On sale');

    await press('Pause sales');
    await press('Yes, pause sales');
    await waitFor(() => expect(entries()[0]).toHaveTextContent('Sales paused'));

    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(entries()[0]).toHaveTextContent('Created'));
    expect(router.state.location.search).toBe('?tab=history&history_offset=20');
  });

  it('lists the bookings of the event by status and page', async () => {
    let asked: Record<string, string> = {};
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail('on_sale')),
      http.get('*/api/v1/admin/bookings', ({ request }) => {
        asked = Object.fromEntries(new URL(request.url).searchParams);
        const offset = Number(asked.offset);
        const data = asked.status
          ? [booking('b1', 'confirmed', '2030-07-01T17:00:00Z')]
          : [booking(`b2-${offset}`, 'pending', null)];
        return HttpResponse.json({
          data,
          pagination: { limit: 20, offset, total: 21, has_more: offset === 0 },
        });
      }),
    );
    const { router } = renderApp('/admin/events/event-1?tab=bookings');
    const user = userEvent.setup();
    const row = async (id: string) =>
      (await screen.findByRole('cell', { name: id })).closest('tr');

    expect(await row('b2-0')).toHaveTextContent(
      /customer-of-b2-0Pending2—.*2030.*—$/,
    );
    expect(asked).toEqual({ event_id: 'event-1', limit: '20', offset: '0' });

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await row('b2-20')).toBeVisible();
    expect(router.state.location.search).toBe(
      '?tab=bookings&booking_offset=20',
    );

    await user.click(screen.getByRole('radio', { name: 'Confirmed' }));
    expect(await row('b1')).toHaveTextContent(/Confirmed2.*45\.00.*2030.*2030/);
    expect(asked).toEqual({
      event_id: 'event-1',
      status: 'confirmed',
      limit: '20',
      offset: '0',
    });
    expect(router.state.location.search).toBe(
      '?tab=bookings&booking_status=confirmed',
    );
  });

  it.each([
    ['bookings', '?tab=bookings', 'bookings', false],
    ['seat figures', '', 'events/event-1/summary', false],
    ['booking figures', '', 'bookings/summary', true],
    ['history', '?tab=history', 'events/event-1/history', false],
  ])('says there is no access to the %s on a 403', async (...row) => {
    const [, tab, path, seatFiguresStay] = row;
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail('on_sale')),
      http.get(`*/api/v1/admin/${path}`, () =>
        HttpResponse.json({ error: 'forbidden' }, { status: 403 }),
      ),
    );
    renderApp(`/admin/events/event-1${tab}`);

    expect(await screen.findByText(/no access/)).toBeVisible();
    if (seatFiguresStay) {
      expect(await screen.findByText('29%')).toBeVisible();
      expect(screen.getByRole('table', { name: 'Sections' })).toBeVisible();
      expect(screen.getAllByText('Unavailable')).toHaveLength(4);
    } else {
      expect(screen.queryByText('29%')).not.toBeInTheDocument();
    }
  });

  it('asks before publishing, pausing and resuming, then shows the new status', async () => {
    let status = 'draft';
    const sent: string[] = [];
    const next: Record<string, string> = {
      publish: 'on_sale',
      pause: 'paused',
      resume: 'on_sale',
    };
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.post('*/api/v1/admin/events/event-1/:action', ({ params }) => {
        const action = String(params.action);
        sent.push(action);
        status = next[action] ?? status;
        return HttpResponse.json({ status });
      }),
    );
    renderApp('/admin/events/event-1');

    expect(
      await screen.findByRole('heading', { name: 'Jazz night' }),
    ).toBeVisible();
    expect(screen.getByText('Main hall')).toBeVisible();
    expect(screen.getByText('Draft')).toBeVisible();
    const breadcrumbs = within(
      screen.getByRole('navigation', { name: 'Breadcrumb' }),
    );
    expect(breadcrumbs.getByRole('link', { name: 'Events' })).toHaveAttribute(
      'href',
      '/admin/events',
    );
    expect(breadcrumbs.getByText('Jazz night')).toHaveAttribute(
      'aria-current',
      'page',
    );

    await press('Publish');
    await press('Not now');
    expect(sent).toEqual([]);

    await press('Publish');
    await press('Yes, publish it');
    expect(await screen.findByText('On sale')).toBeVisible();

    await press('Pause sales');
    expect(sent).toEqual(['publish']);
    await press('Yes, pause sales');
    expect(await screen.findByText('Paused')).toBeVisible();

    await press('Resume sales');
    await press('Yes, resume sales');
    expect(await screen.findByText('On sale')).toBeVisible();
    expect(sent).toEqual(['publish', 'pause', 'resume']);
  });

  it('shows why a change was refused and offers what the event now allows', async () => {
    let status = 'on_sale';
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.post('*/api/v1/admin/events/event-1/pause', () => {
        status = 'cancelled';
        return HttpResponse.json(
          { error: 'event is not on sale' },
          { status: 409 },
        );
      }),
    );
    renderApp('/admin/events/event-1');
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: 'Pause sales' }),
    );
    await user.click(screen.getByRole('button', { name: 'Yes, pause sales' }));

    expect(await screen.findByText('Event is not on sale.')).toBeVisible();
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Cancelled')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Pause sales' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [403, /no access/],
    [404, 'Event not found'],
  ])('explains a %i answer', async (code, message) => {
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        HttpResponse.json({ error: 'refused' }, { status: code }),
      ),
    );
    renderApp('/admin/events/event-1');

    expect(await screen.findByText(message)).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish' }),
    ).not.toBeInTheDocument();
  });

  describe('cancelling', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    const user = () =>
      userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const confirmButton = () =>
      screen.getByRole('button', { name: 'Yes, cancel the event' });

    async function fillIn(actor: ReturnType<typeof user>) {
      await actor.click(
        await screen.findByRole('button', { name: 'Cancel event' }),
      );
      const reason = screen.getByLabelText('Reason');
      const name = screen.getByLabelText('Event name');
      await actor.type(name, 'Jazz night');
      await actor.type(reason, 'The band is ill');
      await waitFor(() => expect(confirmButton()).toBeEnabled());
      await actor.clear(reason);
      expect(confirmButton()).toBeDisabled();
      await actor.type(reason, 'The band is ill');
      expect(confirmButton()).toBeEnabled();
      await actor.clear(name);
      expect(confirmButton()).toBeDisabled();
      await actor.type(name, 'Jazz night');
      expect(confirmButton()).toBeEnabled();
    }

    it('needs a reason and the name, then counts the open bookings down', async () => {
      let status = 'on_sale';
      let open = 13;
      let asked = 0;
      const sent: unknown[] = [];
      server.use(
        http.get('*/api/v1/admin/events/event-1', () => detail(status)),
        http.get('*/api/v1/admin/bookings/summary', () => {
          asked += 1;
          return HttpResponse.json({ ...bookingSummary, open_bookings: open });
        }),
        http.post(
          '*/api/v1/admin/events/event-1/cancel',
          async ({ request }) => {
            sent.push(await request.json());
            status = 'cancelled';
            return HttpResponse.json({ status });
          },
        ),
      );
      renderApp('/admin/events/event-1');
      const actor = user();

      await fillIn(actor);
      const dialog = screen.getByRole('dialog');
      expect(dialog).toHaveTextContent(
        '12 confirmed, 0 held and 1 pending bookings will be cancelled',
      );
      expect(dialog).toHaveTextContent('This is public');
      await actor.click(confirmButton());

      const progress = /Cancelling bookings/;
      expect(await screen.findByText(progress)).toHaveTextContent('13 left');
      expect(sent).toEqual([{ reason: 'The band is ill' }]);
      expect(
        screen.queryByRole('button', { name: 'Cancel event' }),
      ).not.toBeInTheDocument();

      open = 4;
      await vi.advanceTimersByTimeAsync(5_000);
      await waitFor(() =>
        expect(screen.getByText(progress)).toHaveTextContent('4 left'),
      );
      open = 0;
      await vi.advanceTimersByTimeAsync(5_000);
      await waitFor(() =>
        expect(screen.queryByText(progress)).not.toBeInTheDocument(),
      );
      const askedWhenDrained = asked;
      await vi.advanceTimersByTimeAsync(15_000);
      expect(asked).toBe(askedWhenDrained);
    });

    it('still offers it without booking counts and says when it is refused', async () => {
      const forbidden = () =>
        HttpResponse.json({ error: 'forbidden' }, { status: 403 });
      server.use(
        http.get('*/api/v1/admin/events/event-1', () => detail('paused')),
        http.get('*/api/v1/admin/bookings/summary', forbidden),
        http.post('*/api/v1/admin/events/event-1/cancel', forbidden),
      );
      renderApp('/admin/events/event-1?tab=history');
      const actor = user();

      await fillIn(actor);
      expect(screen.getByRole('dialog')).toHaveTextContent(
        'booking counts could not be loaded',
      );
      await actor.click(confirmButton());

      expect(await screen.findByText(/no access/)).toBeVisible();
    });
  });

  it('offers no action and no save once the event has ended', async () => {
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        detail('draft', '2020-07-01T21:00:00Z'),
      ),
    );
    renderApp('/admin/events/event-1?tab=details');

    expect(await screen.findByText('This event has ended.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Publish' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('readonly');
    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument();
  });

  const emailNotice = /will be emailed the new dates/;
  const enter = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it('saves new details and warns about emails only when the dates change', async () => {
    let saved = { ...jazzNight, status: 'on_sale' };
    const sent: unknown[] = [];
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        HttpResponse.json({ event: saved }),
      ),
      http.put('*/api/v1/admin/events/event-1', async ({ request }) => {
        const body = (await request.json()) as typeof jazzNight;
        sent.push(body);
        saved = { ...saved, ...body };
        return HttpResponse.json({ event: saved });
      }),
    );
    renderApp('/admin/events/event-1?tab=details');

    await screen.findByRole('tab', { name: 'Details' });
    enter('Name', 'Blues night');
    await press('Save changes');
    expect(await screen.findByRole('dialog')).not.toHaveTextContent(
      emailNotice,
    );
    expect(sent).toEqual([]);
    await press('Yes, save changes');

    expect(await screen.findByText('Changes saved.')).toBeVisible();
    expect(
      await screen.findByRole('heading', { name: 'Blues night' }),
    ).toBeVisible();
    expect(sent).toEqual([
      {
        name: 'Blues night',
        description: '',
        venue: 'Main hall',
        starts_at: jazzNight.starts_at,
        ends_at: jazzNight.ends_at,
      },
    ]);

    enter('Ends', '2099-08-01T21:00');
    await press('Save changes');
    expect(await screen.findByRole('dialog')).toHaveTextContent(emailNotice);
    await press('Not now');
    expect(sent).toHaveLength(1);
  });

  it.each([
    ['paused', true],
    ['draft', false],
  ])('for a %s event with a new date, mentions emails: %s', async (...row) => {
    const [status, mentioned] = row;
    server.use(http.get('*/api/v1/admin/events/event-1', () => detail(status)));
    renderApp('/admin/events/event-1?tab=details');

    await screen.findByRole('tab', { name: 'Details' });
    enter('Starts', '2099-06-01T18:00');
    await press('Save changes');

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.queryByText(emailNotice) !== null).toBe(mentioned);
  });

  it.each([
    [400, 'invalid event', 'Invalid event.'],
    [403, 'forbidden', /no access/],
  ])('shows a %i answer to a save next to the form', async (...row) => {
    const [code, error, message] = row;
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail('on_sale')),
      http.put('*/api/v1/admin/events/event-1', () =>
        HttpResponse.json({ error }, { status: code }),
      ),
    );
    renderApp('/admin/events/event-1?tab=details');

    await screen.findByRole('tab', { name: 'Details' });
    enter('Name', 'Blues night');
    await press('Save changes');
    await press('Yes, save changes');

    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.getByLabelText('Name')).toHaveValue('Blues night');
  });

  it('locks the form and drops the edit when the event was cancelled meanwhile', async () => {
    let status = 'on_sale';
    server.use(
      http.get('*/api/v1/admin/events/event-1', () => detail(status)),
      http.put('*/api/v1/admin/events/event-1', () => {
        status = 'cancelled';
        return HttpResponse.json(
          { error: 'the event is cancelled or has ended' },
          { status: 409 },
        );
      }),
    );
    renderApp('/admin/events/event-1?tab=details');

    await screen.findByRole('tab', { name: 'Details' });
    enter('Name', 'Blues night');
    await press('Save changes');
    await press('Yes, save changes');

    expect(
      await screen.findByText('The event is cancelled or has ended.'),
    ).toBeVisible();
    await waitFor(() =>
      expect(screen.getByLabelText('Name')).toHaveValue('Jazz night'),
    );
    expect(screen.getByLabelText('Name')).toHaveAttribute('readonly');
    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument();
  });

  function changedByAnotherAdmin(status = 'on_sale') {
    const other = {
      saved: { ...jazzNight, status },
      sent: [] as unknown[],
    };
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        HttpResponse.json({ event: other.saved }),
      ),
      http.put('*/api/v1/admin/events/event-1', async ({ request }) => {
        other.sent.push(await request.json());
        return HttpResponse.json({ event: other.saved });
      }),
    );
    renderApp('/admin/events/event-1?tab=details');
    return other;
  }

  it('keeps what another admin saved in the fields left alone', async () => {
    const other = changedByAnotherAdmin();

    await screen.findByRole('tab', { name: 'Details' });
    enter('Description', 'Doors at seven');
    other.saved = {
      ...other.saved,
      venue: 'Garden stage',
      ends_at: '2099-09-01T21:00:00Z',
    };
    await press('Save changes');
    expect(await screen.findByRole('dialog')).not.toHaveTextContent(
      emailNotice,
    );
    await press('Yes, save changes');

    await waitFor(() =>
      expect(other.sent).toEqual([
        {
          name: 'Jazz night',
          description: 'Doors at seven',
          venue: 'Garden stage',
          starts_at: jazzNight.starts_at,
          ends_at: '2099-09-01T21:00:00Z',
        },
      ]),
    );
  });

  it.each(['before Save', 'while the confirmation is open'])(
    'sends nothing when another admin changed the edited field %s',
    async (moment) => {
      const other = changedByAnotherAdmin();
      const changeVenue = () => {
        other.saved = { ...other.saved, venue: 'Garden stage' };
      };

      await screen.findByRole('tab', { name: 'Details' });
      enter('Venue', 'Roof terrace');
      if (moment === 'before Save') {
        changeVenue();
        await press('Save changes');
      } else {
        await press('Save changes');
        await screen.findByRole('dialog');
        changeVenue();
        await press('Yes, save changes');
      }

      expect(
        await screen.findByText(/Someone else changed this event/),
      ).toBeVisible();
      await waitFor(() =>
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
      );
      expect(screen.getByLabelText('Venue')).toHaveValue('Garden stage');
      expect(other.sent).toEqual([]);
    },
  );

  it('asks again when a change made meanwhile means emails will be sent', async () => {
    const other = changedByAnotherAdmin('draft');

    await screen.findByRole('tab', { name: 'Details' });
    enter('Starts', '2099-06-01T18:00');
    await press('Save changes');
    expect(await screen.findByRole('dialog')).not.toHaveTextContent(
      emailNotice,
    );
    other.saved = { ...other.saved, status: 'on_sale', venue: 'Garden stage' };
    await press('Yes, save changes');

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent(emailNotice),
    );
    expect(other.sent).toEqual([]);
    await press('Yes, save changes');

    await waitFor(() =>
      expect(other.sent).toEqual([
        {
          name: 'Jazz night',
          description: '',
          venue: 'Garden stage',
          starts_at: new Date('2099-06-01T18:00').toISOString(),
          ends_at: jazzNight.ends_at,
        },
      ]),
    );
  });
});
