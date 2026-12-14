import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw/http';
import { beforeEach, describe, expect, it } from 'vitest';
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

describe('admin event page', () => {
  beforeEach(() => {
    sessionStore.signIn(testToken());
    server.use(
      http.get('*/config.json', () =>
        HttpResponse.json({ adminUserIds: TEST_USER_ID }),
      ),
    );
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
    const user = userEvent.setup();
    const press = async (name: string) =>
      user.click(await screen.findByRole('button', { name }));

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

  it('offers no action and no save once the event has ended', async () => {
    server.use(
      http.get('*/api/v1/admin/events/event-1', () =>
        detail('draft', '2020-07-01T21:00:00Z'),
      ),
    );
    renderApp('/admin/events/event-1');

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
  const press = async (name: string) =>
    userEvent.click(await screen.findByRole('button', { name }));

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
    renderApp('/admin/events/event-1');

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
    renderApp('/admin/events/event-1');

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
    renderApp('/admin/events/event-1');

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
    renderApp('/admin/events/event-1');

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
    renderApp('/admin/events/event-1');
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
