import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { evidence } from './support/evidence';
import { fillCredentials, SAGA, watchForProblems } from './support/page';
import { seedEventWithAddOn } from './support/seed';

async function holdAndReview(
  page: Page,
  eventName: string,
  email: string,
  password: string,
) {
  await page.goto('/register');
  await fillCredentials(page, email, password);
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
  await page.getByRole('button', { name: 'Skip food and drinks' }).click();
}

const stubPaymentId = (page: Page) => page.url().split('/').pop()!;

test('pay with the stub provider: wait, methods, success, failure and retry', async ({
  page,
  request,
}) => {
  const problems = watchForProblems(page);
  const { eventName } = await seedEventWithAddOn(request);
  await holdAndReview(
    page,
    eventName,
    `e2e-${randomUUID()}@example.com`,
    randomUUID(),
  );
  const bookingUrl = page.url();
  const bookingId = bookingUrl.split('/').pop()!;

  await test.step('the pay step waits for the payable attempt, then times out', async () => {
    await page.route('**/api/v1/payments?*', (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({
            json: {
              data: [],
              pagination: { limit: 100, offset: 0, total: 0, has_more: false },
            },
          })
        : route.continue(),
    );
    await page.getByRole('button', { name: /^Pay / }).click();
    await expect(page.getByText('Preparing your payment')).toBeVisible();
    await expect(page.getByText(/taking longer than expected/)).toBeVisible({
      timeout: 20_000,
    });
    await page
      .getByText(/taking longer than expected/)
      .scrollIntoViewIfNeeded();
    await evidence(page, 'payment-wait-timeout');
    await page.unroute('**/api/v1/payments?*');
    await page.getByRole('button', { name: 'Check again' }).click();
  });

  await test.step('the customer chooses a method and lands on the stub page', async () => {
    await expect(page.getByRole('button', { name: 'VNPay' })).toBeVisible(SAGA);
    await expect(page.getByRole('button', { name: 'Card' })).toBeVisible();
    await evidence(page, 'payment-method-step');
    await page.getByRole('button', { name: 'VNPay' }).click();
    await expect(page).toHaveURL(/\/payment-webhooks\/stub\//);
    await expect(page.getByRole('button', { name: 'succeed' })).toBeVisible();
    await evidence(page, 'payment-stub-page');
  });
  const firstPaymentId = stubPaymentId(page);

  await test.step('a payment the customer replaced shows it was cancelled', async () => {
    await page.goto(bookingUrl);
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await page.getByRole('button', { name: /^Pay / }).click();
    await expect(page.getByText(/last payment was not completed/)).toBeVisible(
      SAGA,
    );
    await page.getByRole('button', { name: 'Card' }).click();
    await expect(page).toHaveURL(/\/payment-webhooks\/stub\//);
    await page.goto(
      `/payments/return?booking_id=${bookingId}&payment_id=${firstPaymentId}`,
    );
    await expect(page.getByText(/started another one/)).toBeVisible(SAGA);
    await evidence(page, 'payment-cancelled-by-customer');
  });

  await test.step('a failed payment shows its reason and offers to pay again', async () => {
    await page.getByRole('button', { name: 'VNPay' }).click();
    await page.getByRole('button', { name: 'fail' }).click();
    await expect(page).toHaveURL(/\/payments\/return$/);
    await expect(page.getByText(/did not go through/)).toBeVisible(SAGA);
    await expect(page.getByText('Pay again with')).toBeVisible();
    await evidence(page, 'payment-failed-retry');
  });

  await test.step('an expired hold shows the expiry instead of a way to pay', async () => {
    await page.route(`**/api/v1/bookings/${bookingId}`, async (route) => {
      const response = await route.fetch();
      const booking = (await response.json()) as Record<string, unknown>;
      await route.fulfill({
        response,
        json: {
          ...booking,
          status: 'cancelled',
          failure_reason: 'hold_expired',
          hold_expires_at: null,
          hold_seconds_remaining: null,
        },
      });
    });
    await page.reload();
    await expect(page.getByText(/seat hold ran out/)).toBeVisible(SAGA);
    await expect(page.getByRole('button', { name: 'VNPay' })).toBeHidden();
    await evidence(page, 'payment-hold-expired');
    await page.unroute(`**/api/v1/bookings/${bookingId}`);
  });

  await test.step('paying again with the hold alive confirms the booking', async () => {
    await page.goto(bookingUrl);
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await page.getByRole('button', { name: /^Pay / }).click();
    await page.getByRole('button', { name: 'VNPay' }).click();
    await expect(page).toHaveURL(/\/payment-webhooks\/stub\//);
    await page.route('**/api/v1/payments/*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      await route.continue();
    });
    await page.getByRole('button', { name: 'succeed' }).click();
    await expect(page.getByText('Checking your payment')).toBeVisible();
    await evidence(page, 'payment-loading');
    await page.unroute('**/api/v1/payments/*');
    await expect(page.getByText(/Your booking is confirmed/)).toBeVisible(SAGA);
    await expect(page.getByRole('region', { name: 'Ticket' })).toBeVisible();
    await evidence(page, 'payment-return-confirmed');
  });

  expect(problems).toEqual([]);
});

test('a free booking keeps the confirm button', async ({ page, request }) => {
  const { eventName } = await seedEventWithAddOn(request, 0);
  await holdAndReview(
    page,
    eventName,
    `e2e-${randomUUID()}@example.com`,
    randomUUID(),
  );

  await expect(
    page.getByRole('button', { name: 'Confirm booking' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Pay / })).toBeHidden();
  await page
    .getByRole('button', { name: 'Confirm booking' })
    .scrollIntoViewIfNeeded();
  await evidence(page, 'confirm-button-free-booking');
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByText('Your booking is confirmed.')).toBeVisible(SAGA);
});
