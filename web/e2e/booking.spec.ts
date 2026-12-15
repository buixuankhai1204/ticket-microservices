import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { fillCredentials, SAGA, watchForProblems } from './support/page';
import { seedEventWithAddOn } from './support/seed';

const PROPAGATION = { timeout: 60_000, intervals: [1_000, 2_000, 5_000] };

async function eventuallyAfterReload(page: Page, check: () => Promise<void>) {
  await expect(async () => {
    await page.reload();
    await check();
  }).toPass(PROPAGATION);
}

test('register, book, order an add-on during the hold and cancel', async ({
  page,
  request,
}) => {
  const problems = watchForProblems(page);
  const { eventId, eventName, productName } = await seedEventWithAddOn(request);
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();
  const seat = (number: number) =>
    page.getByRole('button', {
      name: new RegExp(`^Floor, row 1, seat ${number},`),
    });

  await test.step('register', async () => {
    await page.goto('/register');
    await fillCredentials(page, email, password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('link', { name: email })).toBeVisible();
  });

  await test.step('sign out and in again', async () => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('link', { name: 'Sign in' }).click();
    await fillCredentials(page, email, password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('link', { name: email })).toBeVisible();
  });

  await test.step('stay signed in across tabs', async () => {
    const second = await page.context().newPage();
    await second.goto('/bookings');
    await expect(second.getByRole('link', { name: email })).toBeVisible();

    await second.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();

    await page.getByRole('link', { name: 'Sign in' }).click();
    await fillCredentials(page, email, password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(second.getByRole('link', { name: email })).toBeVisible();
    await second.close();
  });

  const addOns = page.getByRole('region', { name: 'Your food and drinks' });

  await test.step('hold two seats', async () => {
    await page.goto('/');
    await page
      .getByRole('region', { name: 'All events' })
      .getByRole('link', { name: eventName })
      .click();
    await page.getByRole('link', { name: 'Book tickets' }).click();
    await expect(page).toHaveURL(/\/events\/[^/]+\/book$/);
    await expect(
      page.getByRole('navigation', { name: 'Booking steps' }),
    ).toBeVisible();
    await seat(1).click();
    await seat(2).click();
    await expect(page.getByText('Total for 2 seats: $50.00')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Total for 2 seats: $50.00')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/bookings\/[^/]+$/);
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
    await expect(
      page.locator('[aria-current=step]', { hasText: 'Food and drinks' }),
    ).toBeVisible();
  });

  await test.step('change seats releases the hold and keeps the selection', async () => {
    await page.getByRole('button', { name: 'Change seats' }).click();
    await page.getByRole('button', { name: 'Yes, change seats' }).click();
    await expect(page).toHaveURL(/\/events\/[^/]+\/book$/);
    await expect(page.getByText('Total for 2 seats: $50.00')).toBeVisible();
    await eventuallyAfterReload(page, () =>
      expect(page.getByRole('button', { name: 'Continue' })).toBeEnabled({
        timeout: 2_000,
      }),
    );
    await expect(page.getByText('Total for 2 seats: $50.00')).toBeVisible();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page).toHaveURL(/\/bookings\/[^/]+$/);
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
  });
  const bookingUrl = page.url();

  await test.step('add a drink during the hold', async () => {
    const add = page.getByRole('button', { name: `Add one ${productName}` });
    await add.click();
    await add.click();
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(addOns.getByText('Food and drinks total: $8.00')).toBeVisible(
      SAGA,
    );
    await expect(page.getByRole('timer')).toBeVisible();
  });

  await test.step('review, confirm and keep the order', async () => {
    await page.getByRole('button', { name: 'Continue to review' }).click();
    await expect(
      page.locator('[aria-current=step]', { hasText: 'Review' }),
    ).toBeVisible();
    await expect(page.getByRole('timer')).toBeVisible();
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
    await expect(
      page.locator('[aria-current=step]', { hasText: 'Ticket' }),
    ).toBeVisible();
    await expect(page.getByText('Floor, row 1, seat 2')).toBeVisible();
    await page.reload();
    await expect(addOns.getByText('Placed', { exact: true })).toBeVisible();
    await expect(
      addOns.getByText('Food and drinks total: $8.00'),
    ).toBeVisible();
    await addOns.getByRole('link', { name: 'View order' }).click();
    await expect(page.getByText('Placed', { exact: true })).toBeVisible();
  });
  const orderUrl = page.url();

  await test.step('cancel the booking', async () => {
    await page.goto(bookingUrl);
    await page.getByRole('button', { name: 'Cancel booking' }).click();
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByText('You cancelled this booking.')).toBeVisible();
    await expect(
      addOns.getByText('Cancelled because the booking was cancelled.'),
    ).toBeVisible(SAGA);
  });

  await test.step('the cancelled ticket sits in the wallet under past and cancelled', async () => {
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'My tickets' })
      .click();
    const past = page.getByRole('region', { name: 'Past and cancelled' });
    await expect(
      past.getByRole('link', { name: eventName, exact: true }),
    ).toHaveCount(2);
    await expect(past.getByText('Cancelled', { exact: true })).toHaveCount(2);
    await past
      .locator(`a[href="${new URL(bookingUrl).pathname}"]`)
      .filter({ hasText: /^View ticket/ })
      .click();
    await expect(page).toHaveURL(bookingUrl);
  });

  await test.step('the order and the seats follow', async () => {
    await page.goto(orderUrl);
    await eventuallyAfterReload(page, () =>
      expect(
        page.getByText('Cancelled because the booking was cancelled.'),
      ).toBeVisible({ timeout: 2_000 }),
    );
    await page.goto(`/events/${eventId}/book`);
    await eventuallyAfterReload(page, () =>
      expect(seat(1)).toHaveAccessibleName(/available$/, { timeout: 2_000 }),
    );
  });

  expect(problems).toEqual([]);
});

test('earn stars on one booking, spend them on the next and get them back', async ({
  page,
  request,
}) => {
  const first = await seedEventWithAddOn(request);
  const second = await seedEventWithAddOn(request);
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();
  const seat = (number: number) =>
    page.getByRole('button', {
      name: new RegExp(`^Floor, row 1, seat ${number},`),
    });
  const balance = page
    .getByRole('region', { name: 'Membership' })
    .locator('dt:has-text("Star balance") + dd');
  const priceAndStars = page.getByRole('region', { name: 'Price and stars' });
  const total = priceAndStars.locator('dt:text-is("Total") + dd');

  async function holdSeats(eventName: string, seats: number[]) {
    await page.goto('/');
    await page
      .getByRole('region', { name: 'All events' })
      .getByRole('link', { name: eventName })
      .click();
    await page.getByRole('link', { name: 'Book tickets' }).click();
    for (const number of seats) {
      await seat(number).click();
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
  }

  async function toReview() {
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await expect(
      page.getByRole('button', { name: 'Confirm booking' }),
    ).toBeVisible();
  }

  await test.step('register', async () => {
    await page.goto('/register');
    await fillCredentials(page, email, password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByRole('link', { name: email })).toBeVisible();
  });

  await test.step('confirm a booking on the first event', async () => {
    await holdSeats(first.eventName, [1]);
    await toReview();
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
  });

  await test.step('the confirmed booking earns 10 stars', async () => {
    await page.goto('/profile');
    await eventuallyAfterReload(page, () =>
      expect(balance).toHaveText('10', { timeout: 2_000 }),
    );
    await expect(
      page.getByText('Earned from a confirmed booking'),
    ).toBeVisible();
  });

  await test.step('hold two seats on the second event', async () => {
    await holdSeats(second.eventName, [1, 2]);
    await toReview();
    await expect(total).toHaveText('$50.00', SAGA);
  });
  const bookingUrl = page.url();

  await test.step('spend the 10 stars on a discount', async () => {
    await priceAndStars.getByRole('button', { name: 'Use stars' }).click();
    await expect(
      priceAndStars.getByText('Stars discount (10 stars, 5% off)'),
    ).toBeVisible(SAGA);
    await expect(total).toHaveText('$47.50');
    await expect(
      page.getByRole('button', { name: 'Confirm booking' }),
    ).toBeEnabled();
    await page.goto('/profile');
    await eventuallyAfterReload(page, () =>
      expect(balance).toHaveText('0', { timeout: 2_000 }),
    );
    await expect(page.getByText('Spent on a discount')).toBeVisible();
  });

  await test.step('remove the discount and get the stars back', async () => {
    await page.goto(bookingUrl);
    await toReview();
    await expect(total).toHaveText('$47.50');
    await priceAndStars.getByRole('button', { name: 'Remove stars' }).click();
    await expect(total).toHaveText('$50.00');
    await expect(
      priceAndStars.getByRole('button', { name: 'Use stars' }),
    ).toBeVisible();
    await page.goto('/profile');
    await eventuallyAfterReload(page, () =>
      expect(balance).toHaveText('10', { timeout: 2_000 }),
    );
    await expect(
      page.getByText('Returned after a discount was removed'),
    ).toBeVisible();
  });
});
