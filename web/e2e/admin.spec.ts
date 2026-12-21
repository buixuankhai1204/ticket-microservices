import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCredentials, SAGA, watchForProblems } from './support/page';
import { adminToken } from './support/seed';

const DRAIN = { timeout: 90_000, intervals: [2_000, 5_000] };
const CANCELLED_WITH_EVENT =
  'The event was cancelled, so this booking was too.';

function localDateTime(daysAhead: number) {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

test('publish an event, check a buyer in and cancel the event', async ({
  page,
  browser,
  baseURL,
}) => {
  const adminContext = await browser.newContext({
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(baseURL!).origin,
          localStorage: [{ name: 'tickets.token', value: adminToken() }],
        },
      ],
    },
  });
  const admin = await adminContext.newPage();
  const problems = watchForProblems(admin, watchForProblems(page));
  const eventName = `End-to-end gala ${randomUUID().slice(0, 8)}`;
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();
  const status = (label: string) => admin.getByText(label, { exact: true });
  const seatTotals = admin
    .getByRole('table', { name: 'Sections' })
    .getByRole('row', { name: /^Total/ })
    .getByRole('cell');

  await test.step('the admin saves a draft', async () => {
    await admin.goto('/admin/events/new');
    await admin.getByLabel('Name', { exact: true }).fill(eventName);
    await admin.getByLabel('Venue').fill('Test hall');
    await admin.getByRole('button', { name: 'Next' }).click();
    await admin.getByLabel('Starts').fill(localDateTime(30));
    await admin.getByLabel('Ends').fill(localDateTime(31));
    await admin.getByRole('button', { name: 'Next' }).click();
    await admin.getByLabel('Section name').fill('Floor');
    await admin.getByLabel('Rows', { exact: true }).fill('2');
    await admin.getByLabel('Seats per row').fill('5');
    await admin.getByLabel('Price (USD)', { exact: true }).fill('25');
    await admin.getByRole('button', { name: 'Next' }).click();
    await admin.getByRole('button', { name: 'Save as draft' }).click();
    await expect(admin.getByRole('heading', { name: eventName })).toBeVisible();
    await expect(status('Draft')).toBeVisible();
  });
  const eventPath = new URL(admin.url()).pathname;
  const eventId = eventPath.split('/').pop()!;

  await test.step('the admin publishes it', async () => {
    await admin.getByRole('button', { name: 'Publish' }).click();
    await admin.getByRole('button', { name: 'Yes, publish it' }).click();
    await expect(status('On sale')).toBeVisible();
  });

  await test.step('a buyer books and confirms a seat', async () => {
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
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
  });
  const bookingId = new URL(page.url()).pathname.split('/').pop()!;

  await test.step('the admin checks the booking in', async () => {
    await admin.getByRole('link', { name: 'Check-in' }).click();
    await admin.getByLabel('Event', { exact: true }).selectOption(eventId);
    const input = admin.getByLabel('Booking id');
    await input.fill(bookingId);
    await input.press('Enter');
    await expect(status('Accepted')).toBeVisible();
    await expect(status('Checked in 1 of 1 seats')).toBeVisible();
  });

  await test.step('the admin cancels the event', async () => {
    await admin.goto(eventPath);
    await expect(async () => {
      await admin.reload();
      await expect(seatTotals).toHaveText(
        ['Total', '10', '9', '0', '1', '$25.00'],
        { timeout: 2_000 },
      );
    }).toPass(DRAIN);
    await admin.getByRole('button', { name: 'Cancel event' }).click();
    const dialog = admin.getByRole('dialog', { name: 'Cancel this event?' });
    await expect(dialog).toContainText(
      '1 confirmed, 0 held and 0 pending booking will be cancelled.',
    );
    await dialog.getByLabel('Reason').fill('The venue is closed.');
    await dialog.getByLabel('Event name').fill(eventName);
    await dialog.getByRole('button', { name: 'Yes, cancel the event' }).click();
    await expect(status('Cancelled')).toBeVisible();
  });

  await test.step('the booking is cancelled and the seat is free', async () => {
    const bookingStatus = page.getByText(
      /^(Your booking is confirmed\.|The (event|booking) was cancelled.*)$/,
    );
    await expect
      .poll(async () => {
        await page.reload();
        return bookingStatus.textContent();
      }, DRAIN)
      .toBe(CANCELLED_WITH_EVENT);
    await expect
      .poll(async () => {
        await admin.reload();
        await expect(seatTotals).toHaveCount(6);
        return seatTotals.allTextContents();
      }, DRAIN)
      .toEqual(['Total', '10', '10', '0', '0', '$0.00']);
  });

  expect(problems).toEqual([]);
  await adminContext.close();
});
