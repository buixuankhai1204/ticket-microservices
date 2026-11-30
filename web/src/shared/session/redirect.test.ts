import { describe, expect, it } from 'vitest';
import { safeNext } from './redirect';

describe('safeNext', () => {
  it('keeps a path inside the app', () => {
    expect(safeNext('/bookings/7?tab=seats#top')).toBe(
      '/bookings/7?tab=seats#top',
    );
  });

  it.each([
    null,
    '',
    'bookings',
    'https://evil.example',
    'javascript:alert(1)',
    '//evil.example',
    '/\\evil.example',
    '/\t/evil.example',
    '/.//evil.example',
    '/login?next=/bookings',
  ])('sends %j home', (next) => {
    expect(safeNext(next)).toBe('/');
  });
});
