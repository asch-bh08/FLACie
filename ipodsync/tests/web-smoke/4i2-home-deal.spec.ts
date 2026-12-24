import { test, expect } from '@playwright/test';
import { setupDone } from './setup-done';

// Home's random picks do not change as the page goes live (4i2, 24 Dec): the page the server draws and the live one deal the same, so no cover is fetched twice
// and no tile changes under the finger. New picks still deals others.
test('the random picks of the page as it is drawn are the ones that stay', async ({ page }) => {
  await page.goto('/login');
  await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500); await setupDone(page);
  const tiles = page.locator('.htri-tile .htri-tile-title'); await expect.poll(() => tiles.count(), { timeout: 20_000 }).toBeGreaterThan(8);
  await page.waitForTimeout(1500);   // (the library is in and the shelves are made: from here on an opening is the everyday one)
  for (let i = 0; i < 3; i++) {
    const answer = await page.goto('/'), html = await answer!.text();
    const drawn = await page.evaluate((h) => [...new DOMParser().parseFromString(h, 'text/html').querySelectorAll('.htri-tile .htri-tile-title')].map((e) => e.textContent!.trim()), html);
    expect(drawn.length).toBeGreaterThan(8);
    await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(600);
    expect((await tiles.allTextContents()).map((t) => t.trim())).toEqual(drawn);
  }
  const before = await tiles.allTextContents();
  await page.getByRole('button', { name: 'New picks' }).click();
  await expect.poll(async () => (await tiles.allTextContents()).join() !== before.join()).toBe(true);
});
