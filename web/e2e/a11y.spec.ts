import { randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { brightenPosters, measureContrast } from './support/contrast';
import { fillCredentials, SAGA, watchForProblems } from './support/page';
import { adminToken, seedEventWithAddOn } from './support/seed';

const PHONE = { width: 375, height: 740 };
const DESKTOP = { width: 1280, height: 720 };

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function expectAccessible(page: Page, state: string) {
  await brightenPosters(page);
  const { violations, incomplete } = await new AxeBuilder({ page }).analyze();
  expect
    .soft(
      violations
        .filter(({ impact }) => impact === 'serious' || impact === 'critical')
        .flatMap(({ id, nodes }) =>
          nodes.map(
            ({ target, failureSummary }) =>
              `${id} at ${target.join(' ')}: ${failureSummary}`,
          ),
        ),
      state,
    )
    .toEqual([]);

  const faint: string[] = [];
  for (const { target } of incomplete
    .filter(({ id }) => id === 'color-contrast')
    .flatMap(({ nodes }) => nodes)) {
    const selector = target.join(' ');
    const { ratio, required } = await measureContrast(page, selector);
    if (ratio < required) {
      faint.push(`${selector}: ${ratio.toFixed(2)}, needs ${required}`);
    }
  }
  expect.soft(faint, `${state}, contrast axe left undecided`).toEqual([]);
}

test('the visitor pages have no serious accessibility violation', async ({
  page,
  request,
}) => {
  const problems = watchForProblems(page);
  const { eventId, eventName, productName } = await seedEventWithAddOn(request);
  const seat = (number: number) =>
    page.getByRole('button', {
      name: new RegExp(`^Floor, row 1, seat ${number},`),
    });
  const step = (name: string) =>
    page.locator('[aria-current=step]', { hasText: name });

  await page.goto('/register');
  await fillCredentials(page, `e2e-${randomUUID()}@example.com`, randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();

  await test.step('home', async () => {
    await page.goto('/');
    await expect(
      page
        .getByRole('region', { name: 'All events' })
        .getByRole('link', { name: eventName }),
    ).toBeVisible();
    await expectAccessible(page, 'home');
    await page.setViewportSize(PHONE);
    await expectAccessible(page, 'home on a phone');
    await page.setViewportSize(DESKTOP);
  });

  await test.step('event, on a desktop and a phone', async () => {
    await page.goto(`/events/${eventId}`);
    await expect(
      page.getByRole('link', { name: 'Book tickets' }),
    ).toBeVisible();
    await expectAccessible(page, 'event');
    await page.setViewportSize(PHONE);
    await expectAccessible(page, 'event on a phone');
    await page.setViewportSize(DESKTOP);
  });

  await test.step('seats, with a selection', async () => {
    await page.goto(`/events/${eventId}/book`);
    await seat(1).click();
    await seat(2).click();
    await expect(page.getByText('Total for 2 seats: $50.00')).toBeVisible();
    await expectAccessible(page, 'seats');
    await page.setViewportSize(PHONE);
    await expectAccessible(page, 'seats on a phone');
    await page.setViewportSize(DESKTOP);
  });

  await test.step('food and drinks, review and ticket', async () => {
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
    await page.getByRole('button', { name: `Add one ${productName}` }).click();
    await expectAccessible(page, 'food and drinks');
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await expect(step('Review')).toBeVisible();
    await expectAccessible(page, 'review');
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
    await expectAccessible(page, 'ticket');
  });

  await test.step('wallet, with an upcoming and a cancelled ticket', async () => {
    await page.goto(`/events/${eventId}/book`);
    await seat(3).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('timer')).toBeVisible(SAGA);
    await page.getByRole('button', { name: 'Skip food and drinks' }).click();
    await page.getByRole('button', { name: 'Cancel booking' }).click();
    await page.getByRole('button', { name: 'Yes, cancel it' }).click();
    await expect(page.getByText('You cancelled this booking.')).toBeVisible();
    await page.goto('/bookings');
    await expect(
      page
        .getByRole('region', { name: 'Past and cancelled' })
        .getByRole('link', { name: eventName, exact: true }),
    ).toBeVisible();
    await expectAccessible(page, 'wallet');
  });

  expect(problems).toEqual([]);
});

test('the dashboard and the events table have no serious accessibility violation', async ({
  browser,
  baseURL,
  request,
}) => {
  const { eventId, eventName } = await seedEventWithAddOn(request);
  const paused = await request.post(`/api/v1/admin/events/${eventId}/pause`, {
    headers: { Authorization: `Bearer ${adminToken()}` },
  });
  expect(paused.ok(), await paused.text()).toBe(true);
  const context = await browser.newContext({
    reducedMotion: 'reduce',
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
  try {
    const admin = await context.newPage();
    const problems = watchForProblems(admin);

    await test.step('dashboard', async () => {
      await admin.goto('/admin');
      await expect(
        admin
          .getByRole('region', { name: 'Needs attention' })
          .getByRole('link', { name: eventName }),
      ).toBeVisible();
      await expect(
        admin.getByRole('region', { name: 'Top events' }),
      ).toBeVisible();
      await expectAccessible(admin, 'dashboard');
    });

    await test.step('events table, with a filter and a selected row', async () => {
      await admin.goto(`/admin/events?q=${encodeURIComponent(eventName)}`);
      await admin
        .getByRole('checkbox', { name: `Select ${eventName}` })
        .check();
      await expect(
        admin.getByRole('button', { name: 'Export CSV' }),
      ).toBeVisible();
      await expectAccessible(admin, 'events table');
      await admin.setViewportSize(PHONE);
      await expectAccessible(admin, 'events table on a phone');
    });

    expect(problems).toEqual([]);
  } finally {
    await context.close();
  }
});
