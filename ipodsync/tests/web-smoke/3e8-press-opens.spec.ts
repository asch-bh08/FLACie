import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3e8 (22 Dec): what a button opens is there while the mouse is still down, stays when it comes up, and the next press closes it. A finger opens it as it
// lifts, as before: it may be about to scroll.
test('a menu opens as the mouse goes down and stays', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('html[data-live]').waitFor({ state: 'attached' });
  for (const [name, button, menu] of [['a song\'s More', '.tracks button[aria-haspopup=menu]', '.song-sheet'], ['the account', '.avatar-btn', '.account-menu'], ['the page\'s More', '.pb-sq[aria-haspopup=menu]', '.pb-menu']] as const) {
    const b = page.locator(button).first(); await b.scrollIntoViewIfNeeded(); await b.hover();
    const t = Date.now(); await page.mouse.down();
    await expect(page.locator(menu), `${name}: open before the mouse is up`).toBeVisible({ timeout: 5000 });
    console.log(`[3e8] ${name}: open ${Date.now() - t} ms after the mouse went down`);
    await page.mouse.up(); await page.waitForTimeout(500);
    await expect(page.locator(menu), `${name}: still open`).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(menu)).toHaveCount(0);
    await b.focus(); await page.keyboard.press('Enter'); await expect(page.locator(menu), `${name}: by the keyboard`).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(menu)).toHaveCount(0);
  }
});
