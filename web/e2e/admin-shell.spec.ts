import { expect, test } from '@playwright/test';
import { watchForProblems } from './support/page';
import { adminToken, seedEventWithAddOn } from './support/seed';

test('the admin shell works from the keyboard and remembers the sidebar', async ({
  browser,
  baseURL,
  request,
}) => {
  const { eventId, eventName } = await seedEventWithAddOn(request);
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
  const navigation = admin.getByRole('navigation', { name: 'Admin' });

  await test.step('the skip link moves focus to the main region', async () => {
    await admin.goto('/admin');
    await expect(navigation).toBeVisible();
    await admin.keyboard.press('Tab');
    await expect(
      admin.getByRole('link', { name: 'Skip to content' }),
    ).toBeFocused();
    await admin.keyboard.press('Enter');
    await expect(admin.getByRole('main')).toBeFocused();
  });

  await test.step('a sidebar link reached by keyboard shows a solid 2px outline', async () => {
    await admin.goto('/admin');
    await expect(navigation).toBeVisible();
    for (let tab = 0; tab < 3; tab += 1) {
      await admin.keyboard.press('Tab');
    }
    const overview = navigation.getByRole('link', { name: 'Overview' });
    await expect(overview).toBeFocused();
    await expect(overview).toHaveCSS('outline-style', 'solid');
    await expect(overview).toHaveCSS('outline-width', '2px');
  });

  await test.step('the sidebar collapses and stays collapsed after a reload', async () => {
    await expect(navigation.getByText('Sales')).toBeVisible();
    await admin.getByRole('button', { name: 'Collapse sidebar' }).click();
    await expect(navigation.getByText('Sales')).toBeHidden();
    await admin.reload();
    await expect(
      admin.getByRole('button', { name: 'Expand sidebar' }),
    ).toBeVisible();
    await expect(navigation.getByText('Sales')).toBeHidden();
    await admin.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(navigation.getByText('Sales')).toBeVisible();
  });

  await test.step('the palette finds an event, opens it and Escape returns focus', async () => {
    const opener = admin.getByRole('button', {
      name: /Search events and sections/,
    });
    await opener.focus();
    await admin.keyboard.press('ControlOrMeta+k');
    const palette = admin.getByRole('dialog', {
      name: 'Search the admin console',
    });
    await expect(palette.getByRole('combobox')).toBeFocused();
    await admin.keyboard.press('Escape');
    await expect(palette).toBeHidden();
    await expect(opener).toBeFocused();

    await admin.keyboard.press('ControlOrMeta+k');
    await palette.getByRole('combobox').fill(eventName);
    await expect(
      palette.getByRole('option', { name: eventName }),
    ).toBeVisible();
    await admin.keyboard.press('Enter');
    await expect(admin).toHaveURL(new RegExp(`/admin/events/${eventId}$`));
    await expect(admin.getByRole('main')).toBeFocused();
    await expect(admin.getByRole('heading', { name: eventName })).toBeVisible();
  });

  expect(problems).toEqual([]);
  await context.close();
});
