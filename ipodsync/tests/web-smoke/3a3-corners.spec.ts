import { test, expect, type Page } from '@playwright/test';

// owner, 19 Dec (3a3, "Corners b"): something rounded inside a rounded card follows it: card corner - border - space around, never below half
// the card's corner. Buttons inside a 22 px card are 11 px; a button on its own stays 16 px.
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

for (const w of [1440, 360]) test(`buttons inside a card follow its corner, at ${w} px`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: 900 });
  await signIn(page);
  await page.goto('/settings');
  const inCard = page.locator('.sp .panel .btn, .sp .panel button.k-btn').first();
  await expect(inCard).toBeVisible({ timeout: 20_000 });
  // (Settings redraws once after it opens: read again until it settles)
  await expect.poll(() => inCard.evaluate((e) => e.isConnected ? getComputedStyle(e).borderTopLeftRadius : ''), { timeout: 10_000 }).toBe('11px');
  // (on a phone-width page the cards are 20 px: 11 px is still at least half. Read until it settles as well: a card just replaced has no style, 24 Dec)
  await expect.poll(() => inCard.evaluate((e) => { const c = e.closest('.sp .panel, .sp .admin-block, .sp .stat'); return c?.isConnected ? getComputedStyle(c).borderTopLeftRadius : ''; }), { timeout: 10_000 }).toMatch(/^(20|22)px$/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `test-results/3a3-corners-${w}.png` });
});
