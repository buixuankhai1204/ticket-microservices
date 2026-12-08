import { http, HttpResponse } from 'msw/http';

export function noOrders() {
  return http.get('*/api/v1/product-orders', () =>
    HttpResponse.json({
      data: [],
      pagination: { limit: 20, offset: 0, total: 0, has_more: false },
    }),
  );
}
