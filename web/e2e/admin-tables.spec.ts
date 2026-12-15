import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { watchForProblems } from './support/page';
import { adminToken, seedEventWithAddOn } from './support/seed';

const SEARCH = 'End-to-end show';

test('the admin events table sorts, filters, selects and exports', async ({
  browser,
  baseURL,
  request,
}) => {
  const first = await seedEventWithAddOn(request);
  const second = await seedEventWithAddOn(request);
  const names = [first.eventName, second.eventName];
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
  const table = admin.getByRole('table', { name: 'Events' });
  const rowNames = async () =>
    (await table.getByRole('link').allTextContents()).filter((text) =>
      names.includes(text),
    );

  await test.step('a search shows a removable chip and a result count', async () => {
    await admin.goto(`/admin/events?q=${encodeURIComponent(SEARCH)}`);
    await expect(table.getByRole('link', { name: names[0] })).toBeVisible();
    await expect(table.getByRole('link', { name: names[1] })).toBeVisible();
    await expect(admin.getByText(/^\d+ events?$/)).toBeVisible();
    await expect(
      admin.getByRole('button', { name: `Remove filter Search: ${SEARCH}` }),
    ).toBeVisible();
  });

  await test.step('a header sorts the loaded page and the URL keeps sort with the filter', async () => {
    const header = table.getByRole('button', { name: /^Event/ });
    await header.focus();
    await admin.keyboard.press('Enter');
    await expect(admin.getByText('Sorted within this page')).toBeVisible();
    await expect(admin).toHaveURL(/sort=event(&|$)/);
    await expect(admin).toHaveURL(/q=End-to-end/);
    const ascending = await admin.evaluate(
      (list) =>
        [...list].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true }),
        ),
      names,
    );
    await expect.poll(rowNames).toEqual(ascending);

    await admin.keyboard.press('Space');
    await expect(admin).toHaveURL(/sort=-event(&|$)/);
    await expect.poll(rowNames).toEqual([...ascending].reverse());

    await admin.reload();
    await expect(admin).toHaveURL(/sort=-event(&|$)/);
    await expect(
      table.getByRole('columnheader', { name: /^Event/ }),
    ).toHaveAttribute('aria-sort', 'descending');
    await expect.poll(rowNames).toEqual([...ascending].reverse());
  });

  await test.step('selected rows export as CSV', async () => {
    for (const name of names) {
      await table.getByRole('checkbox', { name: `Select ${name}` }).check();
    }
    await expect(admin.getByText('2 selected')).toBeVisible();
    const download = admin.waitForEvent('download');
    await admin.getByRole('button', { name: 'Export CSV' }).click();
    const path = await (await download).path();
    const lines = (await readFile(path, 'utf8')).split('\r\n');
    expect(lines[0]).toBe('Event,Status,Starts,Venue,Tickets sold');
    expect(lines).toHaveLength(3);
    for (const name of names) {
      expect(lines.some((line) => line.startsWith(name))).toBe(true);
    }
  });

  await test.step('removing the chip clears the search', async () => {
    await admin
      .getByRole('button', { name: `Remove filter Search: ${SEARCH}` })
      .click();
    await expect(admin).not.toHaveURL(/q=/);
    await expect(admin).toHaveURL(/sort=-event/);
  });

  await test.step('the bookings table offers the same header sort', async () => {
    await admin.goto('/admin/bookings');
    const bookings = admin.getByRole('table', { name: 'Bookings' });
    await expect(
      bookings.getByRole('button', { name: /^Seats/ }),
    ).toBeVisible();
    await bookings.getByRole('button', { name: /^Seats/ }).click();
    await expect(admin).toHaveURL(/sort=seats/);
    await expect(
      bookings.getByRole('columnheader', { name: /Seats/ }),
    ).toHaveAttribute('aria-sort', 'ascending');
  });

  expect(problems).toEqual([]);
  await context.close();
});
