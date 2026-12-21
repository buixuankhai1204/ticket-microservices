import { join } from 'node:path';
import { type Page } from '@playwright/test';

export async function evidence(page: Page, name: string) {
  const directory = process.env.E2E_EVIDENCE_DIR;
  if (!directory) return;
  await page.screenshot({
    path: join(directory, `${name}.jpg`),
    type: 'jpeg',
    quality: 70,
    animations: 'disabled',
  });
}
