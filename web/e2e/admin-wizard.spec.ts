import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { watchForProblems } from './support/page';
import { adminToken } from './support/seed';

function localDateTime(daysAhead: number) {
  const date = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

test('the wizard validates each step, keeps entries, saves a draft and publishes it separately', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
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
  const admin = await context.newPage();
  const problems = watchForProblems(admin);
  const eventName = `Wizard gala ${randomUUID().slice(0, 8)}`;
  const step = admin.getByRole('heading', { level: 2 });
  const next = admin.getByRole('button', { name: 'Next' });
  const status = (label: string) => admin.getByText(label, { exact: true });

  await test.step('an invalid Basics step blocks Next', async () => {
    await admin.goto('/admin/events/new');
    await next.click();
    await expect(admin.getByText('Enter a name.')).toBeVisible();
    await expect(step).toHaveText('Basics');
    await admin.getByLabel('Name', { exact: true }).fill(eventName);
    await admin.getByLabel('Venue').fill('Test hall');
    await next.click();
    await expect(step).toHaveText('Schedule');
  });

  await test.step('Back keeps what was typed', async () => {
    await admin.getByRole('button', { name: 'Back' }).click();
    await expect(admin.getByLabel('Name', { exact: true })).toHaveValue(
      eventName,
    );
    await next.click();
  });

  await test.step('Schedule, Seating and Review lead to a draft', async () => {
    await admin.getByLabel('Starts').fill(localDateTime(30));
    await admin.getByLabel('Ends').fill(localDateTime(29));
    await next.click();
    await expect(
      admin.getByText('The end must be after the start.'),
    ).toBeVisible();
    await expect(step).toHaveText('Schedule');
    await admin.getByLabel('Ends').fill(localDateTime(31));
    await next.click();
    await admin.getByLabel('Section name').fill('Floor');
    await admin.getByLabel('Rows', { exact: true }).fill('2');
    await admin.getByLabel('Seats per row').fill('5');
    await admin.getByLabel('Price (USD)', { exact: true }).fill('25');
    await next.click();
    await expect(step).toHaveText('Review');
    await expect(admin.getByRole('status')).toHaveText('10');
    await admin.getByRole('button', { name: 'Save as draft' }).click();
    await expect(admin.getByRole('heading', { name: eventName })).toBeVisible();
    await expect(status('Draft')).toBeVisible();
  });

  await test.step('Publish is a separate confirmed action', async () => {
    await admin.getByRole('button', { name: 'Publish' }).click();
    await admin.getByRole('button', { name: 'Yes, publish it' }).click();
    await expect(status('On sale')).toBeVisible();
  });

  expect(problems).toEqual([]);
});
