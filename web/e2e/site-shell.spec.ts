import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { fillCredentials, watchForProblems } from './support/page';

test('the site shell moves its links to a bottom tab bar on a phone', async ({
  page,
}) => {
  const problems = watchForProblems(page);
  const main = page.getByRole('navigation', { name: 'Main' });

  await page.goto('/register');
  await fillCredentials(page, `e2e-${randomUUID()}@example.com`, randomUUID());
  await page.getByRole('button', { name: 'Create account' }).click();

  await test.step('desktop keeps the links under the header', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const header = await page.getByRole('banner').boundingBox();
    const nav = await main.boundingBox();
    expect(nav!.y).toBeLessThan(header!.y + header!.height);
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

  expect(problems).toEqual([]);
});
