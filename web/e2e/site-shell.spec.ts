import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCredentials, watchForProblems } from './support/page';
import { seedEventWithAddOn } from './support/seed';

test('the site shell moves its links to a bottom tab bar on a phone', async ({
  page,
  request,
}) => {
  const { eventId } = await seedEventWithAddOn(request);
  const problems = watchForProblems(page);
  const main = page.getByRole('navigation', { name: 'Main' });

  await page.goto('/register');
  const email = `e2e-${randomUUID()}@example.com`;
  await fillCredentials(page, email, randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('link', { name: email })).toBeVisible();

  await test.step('desktop keeps the links under the header', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(main).toHaveCSS('position', 'static');
    await main.getByRole('link', { name: 'My tickets' }).click();
    await expect(
      page.getByRole('heading', { name: 'My tickets' }),
    ).toBeVisible();
    await expect(page.getByText('You have no tickets yet')).toBeVisible();
  });

  await test.step('a phone gets a bar fixed to the bottom', async () => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/');
    const nav = await main.boundingBox();
    expect(nav!.y + nav!.height).toBeCloseTo(800, 0);
    await main.getByRole('link', { name: 'My orders' }).click();
    await expect(
      page.getByRole('heading', { name: 'My orders' }),
    ).toBeVisible();
  });

  await test.step('the pinned Book bar and the seat bar sit above the tab bar, not under it', async () => {
    await page.goto(`/events/${eventId}`);
    const sitsAboveTabBar = async (kind: 'book' | 'seats') => {
      const bar = page.locator(`[data-sticky-kind=${kind}]`);
      await expect(bar).toBeVisible();
      await expect(main).toBeVisible();
      const barBox = await bar.boundingBox();
      const navBox = await main.boundingBox();
      expect(barBox!.y + barBox!.height).toBeLessThanOrEqual(navBox!.y + 1);
      expect(navBox!.y + navBox!.height).toBeCloseTo(800, 0);
    };

    await sitsAboveTabBar('book');
    await page.goto(`/events/${eventId}/book`);
    await page.getByRole('button', { name: /^Floor, row 1, seat 1,/ }).click();
    await sitsAboveTabBar('seats');
  });

  expect(problems).toEqual([]);
});
