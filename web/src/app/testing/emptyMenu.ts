import { http, HttpResponse } from 'msw/http';

export function emptyMenu() {
  return http.get('*/api/v1/products/events/:eventId/menu', () =>
    HttpResponse.json({
      data: [],
      pagination: { limit: 100, offset: 0, total: 0, has_more: false },
    }),
  );
}
