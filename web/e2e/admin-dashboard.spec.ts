import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCredentials, SAGA, watchForProblems } from './support/page';
import { adminToken, seedEventWithAddOn } from './support/seed';

const PROPAGATION = { timeout: 60_000, intervals: [1_000, 2_000, 5_000] };

test('the dashboard shows sales and top events, and a refused check-ins read stays on its card', async ({
  browser,
  baseURL,
  page,
  request,
}) => {
  const { eventName } = await seedEventWithAddOn(request);
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();

  await test.step('a buyer books and confirms the whole first row', async () => {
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
    for (const seat of [1, 2, 3, 4, 5]) {
      await page
        .getByRole('button', {
          name: new RegExp(`^Floor, row 1, seat ${seat},`),
        })
        .click();
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
  });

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
  const card = (label: string) =>
    admin.getByText(label, { exact: true }).locator('xpath=..');

  await test.step('the cards, the attention list and the top events render', async () => {
    await admin.goto('/admin');
    await expect(
      admin.getByRole('heading', { name: 'Overview' }),
    ).toBeVisible();
    await expect(card('Events on sale')).toContainText(/[1-9]/);
    await expect(async () => {
      await admin.reload();
      await expect(card('Seats sold')).toContainText(/[1-9]/, {
        timeout: 2_000,
      });
    }).toPass(PROPAGATION);
    await expect(card('Sell-through')).toContainText('%');
    await expect(
      admin.getByRole('region', { name: 'Needs attention' }),
    ).toBeVisible();
    await expect(
      admin
        .getByRole('region', { name: 'Top events' })
        .getByRole('listitem')
        .first(),
    ).toBeVisible();
  });

  await test.step('a refused summary read changes only the check-ins card', async () => {
    await admin.route('**/api/v1/admin/bookings/summary*', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'admin access required' }),
      }),
    );
    await admin.goto('/admin');
    await expect(
      admin.getByText('You have no access to check-ins.'),
    ).toBeVisible();
    await expect(card('Seats sold')).toContainText(/[1-9]/);
    await expect(
      admin
        .getByRole('region', { name: 'Top events' })
        .getByRole('listitem')
        .first(),
    ).toBeVisible();
    await expect(admin.getByText(/no access to this page/)).toBeHidden();
  });

  expect(problems).toEqual([]);
  await context.close();
});
