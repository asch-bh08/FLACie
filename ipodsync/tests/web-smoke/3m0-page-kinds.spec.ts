import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner, 21 Dec (3m0): albums, playlists, artists and Liked songs easy to tell apart: each says what it is with its icon; Liked songs has the
// heart for a cover and its title in the accent; an album's songs are numbered. The phone's: PageKindTest.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

test('each kind of page says what it is', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab');
  await expect(page.locator('.page-kind').first()).toHaveText(/^Artist$/i, { timeout: 20_000 });
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await expect(page.locator('.page-kind').first()).toHaveText(/^Album/i);
  await expect(page.locator('.tracks .track-no').first()).toBeVisible();
  await page.goto('/favorites');
  await expect(page.locator('.page-kind').first()).toHaveText(/Liked songs/i, { timeout: 20_000 });
  await expect(page.locator('.liked-cover')).toBeVisible();
});

// Owner, 21 Dec (3m1): menus grow out of the button that opened them, like the profile letter's
test('the profile menu and a page\'s More grow from their button', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const av = page.locator('.account-btn, .avatar-btn, [aria-label^="Account"]').first();
  await av.click();
  const menu = page.locator('.account-menu').first();
  await expect(menu).toHaveClass(/grow-from-tap/);
  const o = await menu.evaluate((el) => el.style.transformOrigin);
  expect(o).toMatch(/px/);
  await page.keyboard.press('Escape');
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.pb-more > button').click();
  await expect(page.locator('.pb-menu')).toHaveClass(/grow-from-tap/);
});
