import { expect, type Page } from '@playwright/test';

export const SAGA = { timeout: 150_000 };

export async function fillCredentials(
  page: Page,
  email: string,
  password: string,
) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
}

export function watchForProblems(page: Page, problems: string[] = []) {
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) {
      problems.push(message.text());
    }
  });
  return problems;
}

export async function startPayment(page: Page, method: 'VNPay' | 'Card') {
  await page.getByRole('button', { name: /^Pay / }).click();
  await page.getByRole('button', { name: method }).click();
  await expect(page).toHaveURL(/\/payment-webhooks\/stub\//, SAGA);
}

export async function payForBooking(page: Page) {
  await startPayment(page, 'VNPay');
  await page.getByRole('button', { name: 'succeed' }).click();
  await expect(page).toHaveURL(/\/payments\/return$/);
  await expect(page.getByText(/Your booking is confirmed/)).toBeVisible(SAGA);
  await page.getByRole('link', { name: 'View your booking' }).click();
  await expect(page).toHaveURL(/\/bookings\/[^/]+$/);
  await expect(page.getByText('Your booking is confirmed.')).toBeVisible();
}
