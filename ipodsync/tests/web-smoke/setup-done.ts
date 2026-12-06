import { Page } from '@playwright/test';

/** Presses Done on Home's setup guide when it is up (an admin's first run): Home leaves the circle selector out until then (owner, 6 Dec). */
export async function setupDone(page: Page) {
  const done = page.locator('.admin-guide').getByRole('button', { name: 'Done' });
  try { await done.waitFor({ state: 'visible', timeout: 4000 }); } catch { return; }
  await done.click();
  await page.locator('.admin-guide').waitFor({ state: 'detached', timeout: 10_000 });
}
