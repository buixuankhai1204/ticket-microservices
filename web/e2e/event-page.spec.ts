import { expect, test } from '@playwright/test';
import { seedEventWithAddOn } from './support/seed';

test('the event page keeps Book tickets in view on a phone and in the header on a desktop', async ({
  page,
  request,
}) => {
  const { eventId, eventName } = await seedEventWithAddOn(request);
  const book = page.getByRole('link', { name: 'Book tickets' });
  const stickyBar = page.locator('[data-sticky-kind=book]');

  await test.step('on a phone the sticky bar carries the action', async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`/events/${eventId}`);
    await expect(
      page.getByRole('heading', { level: 1, name: eventName }),
    ).toBeVisible();
    await expect(stickyBar).toBeVisible();
    await expect(
      stickyBar.getByRole('link', { name: 'Book tickets' }),
    ).toBeInViewport();
    await expect(book).toHaveCount(1);
  });

  await test.step('on a phone choosing a seat swaps the bar for the selection bar', async () => {
    await page.getByRole('button', { name: /^Floor, row 1, seat 1,/ }).click();
    await expect(
      page.getByRole('link', { name: 'Sign in to book' }),
    ).toBeInViewport();
    await expect(stickyBar).toBeHidden();
  });

  await test.step('on a desktop the header carries it and the bar is gone', async () => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/events/${eventId}`);
    await expect(stickyBar).toBeHidden();
    await expect(book).toHaveCount(1);
    await expect(book).toBeInViewport();
  });

  await test.step('Book tickets opens the seat selection and tabs stay in the address', async () => {
    await book.click();
    await expect(page).toHaveURL(new RegExp(`/events/${eventId}/book$`));
    await expect(
      page.getByRole('button', { name: /^Floor, row 1, seat 1,/ }),
    ).toBeVisible();
    await page.goto(`/events/${eventId}`);
    await page.getByRole('tab', { name: 'Food and drinks' }).click();
    await expect(page).toHaveURL(/\?tab=food$/);
  });
});
