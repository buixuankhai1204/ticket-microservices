import { expect, test } from '@playwright/test';
import { watchForProblems } from './support/page';
import { seedEventWithAddOn } from './support/seed';

test('the home page shows the hero, poster tabs and a quick bar that opens the seats', async ({
  page,
  request,
}) => {
  const { eventId, eventName } = await seedEventWithAddOn(request);
  const problems = watchForProblems(page);

  await page.goto('/');
  const carousel = page.getByRole('region', { name: 'Featured events' });
  await expect(carousel).toBeVisible();
  await expect(carousel.getByRole('link', { name: /^Book now: / })).toHaveCount(
    1,
  );

  await test.step('the event sits in Coming soon as a poster card', async () => {
    await page.getByRole('tab', { name: 'Coming soon' }).click();
    await expect(page).toHaveURL(/\?tab=soon$/);
    await expect(
      page.getByRole('tabpanel', { name: 'Coming soon' }).getByRole('link', {
        name: new RegExp(eventName),
      }),
    ).toBeVisible();
  });

  await test.step('the quick bar opens the seats step', async () => {
    const bar = page.getByRole('form', { name: 'Quick booking' });
    await bar.getByRole('combobox', { name: 'Event' }).selectOption(eventId);
    await bar.getByRole('button', { name: 'Book' }).click();
    await expect(page).toHaveURL(new RegExp(`/events/${eventId}/book$`));
    await expect(
      page.getByRole('button', { name: /^Floor, row 1, seat 1,/ }),
    ).toBeVisible();
  });

  expect(problems).toEqual([]);
});
