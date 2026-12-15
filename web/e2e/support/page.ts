import { type Page } from '@playwright/test';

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
