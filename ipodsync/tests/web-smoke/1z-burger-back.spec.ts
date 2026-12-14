import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// Owner, 13 Dec (1b2): "the back button here is weirdly palce and remvoes the hambaeurge menu button ... which needs adding to avery apge":
// on a PC the ☰ stays top left on every page, and Back sits after it, beside the page title.
test('a page with Back keeps the ☰ at the top left, Back beside the title', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  const burger = page.locator('.topbar .top-burger');
  const back = page.locator('.topbar .frame-back');
  await expect(back).toBeVisible({ timeout: 20_000 });
  await expect(burger).toBeVisible();
  const b = (await burger.boundingBox())!, k = (await back.boundingBox())!;
  expect(b.x).toBeLessThan(k.x);
  // the ☰ still folds the menu
  const rail = page.locator('#main-rail');
  const w0 = (await rail.boundingBox())!.width;
  await burger.click();
  await expect.poll(async () => (await rail.boundingBox())!.width).not.toBe(w0);
});

// (found with 1b2) a short PC window (1366x500, a laptop with the browser's bars showing): the side menu drops to its icons, and no word in it is cut
test('a short PC window: the side menu shows its icons with no word cut off', async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 1366, height: 500 });
  await page.goto('/albums');
  const links = page.locator('#main-rail a');
  await expect(links.first()).toBeVisible({ timeout: 20_000 });
  const cut = await links.evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== 'none' && e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!.trim()));
  expect(cut).toEqual([]);
});
