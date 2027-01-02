import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 5b6 (1 Jan): Home has a cover behind it on the web too, also while a radio station plays a song whose picture is not found. Then the picture of the last own song (or of what
// stands in the half circle) lies under it, and Home never stands on bare grey.
const pic = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#a33"/></svg>';
const drawn = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.home-cover .cover.in img')].filter((i) => i.complete && i.naturalWidth > 1 && i.offsetParent).length);
test.use({ locale: 'en-GB', actionTimeout: 10_000 });
test('a cover stands behind Home while the radio plays a song without a picture', async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: 1900, height: 945 });
  let none = false; const asked: string[] = [];
  await page.route('**/art/**', (r) => { const u = decodeURIComponent(r.request().url()); if (none && /radio|live|onair|http/i.test(u.split('/art/')[1] ?? '')) { asked.push(u); return r.fulfill({ status: 404 }); } return r.fulfill({ contentType: 'image/svg+xml', body: pic }); });
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.goto('/'); await setupDone(page);
  await expect.poll(() => drawn(page), { timeout: 20_000, message: 'nothing plays: a cover is there' }).toBeGreaterThan(0);
  none = true; const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto('/radio'); await ws; await page.waitForTimeout(1500); await page.locator('.tuner-stop').first().click({ timeout: 20_000 });
  await expect(page.locator('.tuner-now').first()).toContainText('ON AIR', { timeout: 20_000 });
  await page.locator('a[href="/"]:visible').first().click(); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
  const srcs = await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.home-cover img')].map((i) => [i.parentElement!.className, i.src.slice(-60), i.naturalWidth]));
  console.log(JSON.stringify(srcs), asked.length); await page.screenshot({ path: 'test-results/5b6-radio.png' });
  expect(await drawn(page), 'the radio plays: a cover is still there').toBeGreaterThan(0);
});
