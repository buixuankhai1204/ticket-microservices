import { http, HttpResponse } from 'msw/http';
import { setupServer } from 'msw/node';

export const server = setupServer(
  http.get('*/config.json', () => HttpResponse.json({ adminUserIds: '' })),
);
