import { test, expect, Page } from '@playwright/test';

// Item 7 (owner, 30 Nov: navigation "like Spotify"): Back closes an open sheet or pop-up first, and only then leaves the page or the player.
// Item 19: volume to max in one move, and the same move again goes back.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

async function playSomething(page: Page) {
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.waitForTimeout(1200);
}

test('Back closes the account panel and stays on the page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/settings'); await page.waitForTimeout(800);
  await page.locator('.avatar-btn').click();
  await expect(page.locator('.account-menu.am-more')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page.locator('.account-menu.am-more')).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/settings');
});

test('the panel closed by a tap outside leaves Back to leave the page as before', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/'); await page.waitForTimeout(600);
  await page.goto('/settings'); await page.waitForTimeout(800);
  await page.locator('.avatar-btn').click();
  await expect(page.locator('.account-menu.am-more')).toBeVisible();
  await page.mouse.click(40, 860);
  await expect(page.locator('.account-menu.am-more')).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.goBack(); await page.waitForTimeout(800);
  expect(new URL(page.url()).pathname).toBe('/');
});

test('Back closes the player\'s More menu first, then the player', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playSomething(page);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible(); await page.waitForTimeout(1200);
  await page.locator('.ls-dock .np-more button').first().click();
  await expect(page.locator('.np-more .song-sheet')).toBeVisible();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(page.locator('.np-more .song-sheet')).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await page.goBack();
  await expect(page.locator('.ls-names h2')).toHaveCount(0, { timeout: 5000 });
});

test('Max in the Sound pop-up puts the volume at full and the same press puts it back', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playSomething(page);
  const slider = page.locator('.player .vol input[type=range]');
  await slider.fill('40'); await slider.dispatchEvent('change'); await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible(); await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'Sound options' }).click();
  const max = page.locator('.ls-volpill-pop .pop-max');
  await max.click();
  await expect(max).toHaveAttribute('aria-pressed', 'true');
  await expect(slider).toHaveValue('100');
  await max.click();
  await expect(max).toHaveAttribute('aria-pressed', 'false');
  await expect(slider).toHaveValue('40');
});

test('Shift+M puts the volume at full and back, from anywhere but a text box', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playSomething(page);
  const slider = page.locator('.player .vol input[type=range]');
  await slider.fill('40'); await slider.dispatchEvent('change'); await page.waitForTimeout(500);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Shift+M');
  await expect(slider).toHaveValue('100');
  await page.keyboard.press('Shift+M');
  await expect(slider).toHaveValue('40');
});
