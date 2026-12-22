import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { evidence } from './support/evidence';
import { fillCredentials, SAGA } from './support/page';
import { seedEventWithAddOn } from './support/seed';

test.skip(
  !process.env.E2E_SHORT_HOLD,
  'needs a booking service with a short BOOKING_HOLD_TIMEOUT',
);

test('a hold that runs out while the customer is on the provider page is shown as expired', async ({
  page,
  request,
}) => {
  const { eventName } = await seedEventWithAddOn(request);
  const email = `e2e-${randomUUID()}@example.com`;
  await page.goto('/register');
  await fillCredentials(page, email, randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('link', { name: email })).toBeVisible();
  await page.goto('/');
  await page
    .getByRole('region', { name: 'All events' })
    .getByRole('link', { name: eventName })
    .click();
  await page.getByRole('link', { name: 'Book tickets' }).click();
  await page.getByRole('button', { name: /^Floor, row 1, seat 1,/ }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('timer')).toBeVisible(SAGA);
  const bookingId = page.url().split('/').pop()!;
  await page.getByRole('button', { name: 'Skip food and drinks' }).click();
  await page.getByRole('button', { name: /^Pay / }).click();
  await page.getByRole('button', { name: 'VNPay' }).click();
  await expect(page).toHaveURL(/\/payment-webhooks\/stub\//);

  await expect
    .poll(
      () =>
        page.evaluate(async (id) => {
          const response = await fetch(`/api/v1/bookings/${id}`, {
            headers: {
              Authorization: `Bearer ${localStorage.getItem('tickets.token')}`,
            },
          });
          return ((await response.json()) as { status: string }).status;
        }, bookingId),
      { timeout: 120_000, intervals: [2_000] },
    )
    .toBe('cancelled');

  await page.getByRole('button', { name: 'fail' }).click();
  await expect(page).toHaveURL(/\/payments\/return$/);
  await expect(page.getByText(/seat hold ran out/)).toBeVisible(SAGA);
  await expect(page.getByRole('button', { name: 'VNPay' })).toBeHidden();
  await evidence(page, 'payment-hold-expired');
});
