import type { RouteObject } from 'react-router';
import { LoadingState } from '@/shared/ui/Skeleton';
import { RequireSession } from './guards/RequireSession';
import { AppLayout } from './layout/AppLayout';
import { RouteError } from './layout/RouteError';
import { NotFoundPage } from './pages/NotFoundPage';

const pages: RouteObject[] = [
  {
    index: true,
    lazy: async () => ({
      Component: (await import('./pages/EventsPage')).EventsPage,
    }),
  },
  {
    Component: RequireSession,
    children: [
      {
        path: 'bookings',
        lazy: async () => ({
          Component: (await import('./pages/BookingsPage')).BookingsPage,
        }),
      },
      {
        path: 'bookings/:bookingId',
        lazy: async () => ({
          Component: (await import('./pages/BookingPage')).BookingPage,
        }),
      },
      {
        path: 'orders',
        lazy: async () => ({
          Component: (await import('./pages/OrdersPage')).OrdersPage,
        }),
      },
      {
        path: 'orders/:orderId',
        lazy: async () => ({
          Component: (await import('./pages/OrderPage')).OrderPage,
        }),
      },
      {
        path: 'admin',
        lazy: async () => ({
          Component: (await import('./pages/admin/AdminLayout')).AdminLayout,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import('./pages/admin/OverviewPage'))
                .OverviewPage,
            }),
          },
          {
            path: 'products',
            lazy: async () => ({
              Component: (await import('./pages/admin/ProductsPage'))
                .ProductsPage,
            }),
          },
          {
            path: 'products/new',
            lazy: async () => ({
              Component: (await import('./pages/admin/ProductEditorPage'))
                .NewProductPage,
            }),
          },
          {
            path: 'products/:productId',
            lazy: async () => ({
              Component: (await import('./pages/admin/ProductEditorPage'))
                .EditProductPage,
            }),
          },
          {
            path: 'inventory',
            lazy: async () => ({
              Component: (await import('./pages/admin/InventoryPage'))
                .InventoryPage,
            }),
          },
          {
            path: 'users',
            lazy: async () => ({
              Component: (await import('./pages/admin/UsersPage')).UsersPage,
            }),
          },
          {
            path: 'analytics',
            lazy: async () => ({
              Component: (await import('./pages/admin/AnalyticsPage'))
                .AnalyticsPage,
            }),
          },
          {
            path: 'events',
            lazy: async () => ({
              Component: (await import('./pages/admin/EventsPage')).EventsPage,
            }),
          },
          {
            path: 'check-in',
            lazy: async () => ({
              Component: (await import('./pages/admin/CheckInPage'))
                .CheckInPage,
            }),
          },
          {
            path: 'events/new',
            lazy: async () => ({
              Component: (await import('./pages/admin/CreateEventPage'))
                .CreateEventPage,
            }),
          },
          {
            path: 'events/:eventId',
            lazy: async () => ({
              Component: (await import('./pages/admin/EventDetailPage'))
                .EventDetailPage,
            }),
          },
          {
            path: 'bookings',
            lazy: async () => ({
              Component: (await import('./pages/admin/BookingsPage'))
                .BookingsPage,
            }),
          },
        ],
      },
      {
        path: 'profile',
        lazy: async () => ({
          Component: (await import('./pages/ProfilePage')).ProfilePage,
        }),
      },
    ],
  },
  {
    path: 'events/:eventId',
    lazy: async () => ({
      Component: (await import('./pages/EventPage')).EventPage,
    }),
  },
  {
    path: 'events/:eventId/book',
    lazy: async () => ({
      Component: (await import('./pages/EventBookPage')).EventBookPage,
    }),
  },
  {
    path: 'login',
    lazy: async () => ({
      Component: (await import('./pages/LoginPage')).LoginPage,
    }),
  },
  {
    path: 'register',
    lazy: async () => ({
      Component: (await import('./pages/RegisterPage')).RegisterPage,
    }),
  },
  { path: '*', Component: NotFoundPage },
];

export const routes: RouteObject[] = [
  {
    Component: AppLayout,
    ErrorBoundary: RouteError,
    HydrateFallback: LoadingState,
    children: [{ ErrorBoundary: RouteError, children: pages }],
  },
];
