import { http, HttpResponse } from 'msw/http';
import { describe, expect, it } from 'vitest';
import { server } from '@/shared/testing/server';
import { listAdminEvents } from './events';

describe('listAdminEvents', () => {
  it('requests the admin page and maps event rows with seat counts', async () => {
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get('status')).toBe('on_sale');
        expect(url.searchParams.get('q')).toBe('jazz');
        expect(url.searchParams.get('when')).toBe('upcoming');
        expect(url.searchParams.get('limit')).toBe('20');
        expect(url.searchParams.get('offset')).toBe('40');

        return HttpResponse.json({
          data: [
            {
              event: {
                id: 'event-1',
                name: 'Jazz night',
                description: 'Live jazz',
                venue: 'Main hall',
                starts_at: '2030-07-01T18:00:00Z',
                ends_at: '2030-07-01T21:00:00Z',
                created_at: '2030-06-01T12:00:00Z',
                status: 'on_sale',
                cancel_reason: null,
              },
              seats: { capacity: 100, available: 30, reserved: 10, booked: 60 },
            },
          ],
          pagination: { limit: 20, offset: 40, total: 41, has_more: false },
        });
      }),
    );

    const page = await listAdminEvents({
      status: 'on_sale',
      q: 'jazz',
      when: 'upcoming',
      offset: 40,
    });

    expect(page.data[0]).toMatchObject({
      id: 'event-1',
      name: 'Jazz night',
      status: 'on_sale',
      seats: { capacity: 100, booked: 60 },
    });
    expect(page.pagination.offset).toBe(40);
  });

  it('leaves a blank search out of the request', async () => {
    let search = '';
    server.use(
      http.get('*/api/v1/admin/events', ({ request }) => {
        search = new URL(request.url).search;
        return HttpResponse.json({
          data: [],
          pagination: { limit: 20, offset: 0, total: 0, has_more: false },
        });
      }),
    );

    await listAdminEvents({ q: '   ', offset: 0 });

    expect(new URLSearchParams(search).has('q')).toBe(false);
  });
});
