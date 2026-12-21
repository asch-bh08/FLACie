import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner's video, 21 Dec (3o4): switching Playlists / Quick picks on Home left the dial's card empty for a moment (the new dial grew from nothing).
// Now it turns in from three-quarters size, half seen, so the card is never empty.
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

test('switching the dial tab never leaves the card empty', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page);
  await page.goto('/');
  const picks = page.locator('.htri-tabs [role=tab]', { hasText: 'Quick picks' });
  await expect(picks).toBeEnabled({ timeout: 20_000 });
  await picks.click();
  const spin = page.locator('.htri-spin');
  await expect(spin).toHaveClass(/swap/);
  // at the first frame the new dial is already half seen and three-quarters size
  const start = await spin.evaluate(el => { const a = el.getAnimations()[0]; a.pause(); a.currentTime = 0; const cs = getComputedStyle(el); return { o: +cs.opacity, m: new DOMMatrix(cs.transform) }; });
  expect(start.o).toBeGreaterThanOrEqual(0.45);
  expect(Math.hypot(start.m.a, start.m.b)).toBeGreaterThanOrEqual(0.7);
});
