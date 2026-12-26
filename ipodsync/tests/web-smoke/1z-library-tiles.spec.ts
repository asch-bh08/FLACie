import { test, expect, type Page } from '@playwright/test';

// plan D7 (13 Dec): the web's Library has the phone's New songs tile, which opens Songs newest first
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1500);
}

test('Library: New songs tile opens Songs sorted Recently added', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/library');
  const tile = page.locator('a.lib-tile', { hasText: 'New songs' });
  await expect(tile).toBeVisible({ timeout: 15_000 });
  await expect(tile).toContainText(/\d+ added/);
  await tile.click();
  await expect(page).toHaveURL(/\/songs\?sort=new/);
  await expect(page.locator('.explore, .xbar, body')).toContainText('Recently added', { timeout: 15_000 });
});

for (const path of ['/artists', '/genres']) {
  test(`${path} is a list on a phone and a grid on a PC`, async ({ page }) => {
    await signIn(page);
    for (const [w, many] of [[390, false], [1440, true]] as const) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.goto(path); await page.waitForTimeout(2500);
      const xs = await page.evaluate(() => [...document.querySelectorAll('main .grid > a.card')].slice(0, 4).map((e) => Math.round(e.getBoundingClientRect().x)));
      expect(xs.length).toBeGreaterThanOrEqual(2);
      expect(new Set(xs).size > 1, `${w}: ${xs}`).toBe(many);
      // the page's own tab is in sight (Genres stood past the edge of a phone)
      await expect(page.locator('.mood-chips [aria-selected="true"]')).toBeInViewport({ ratio: 1 });
      if (w === 390) expect(await page.locator('.mood-chips').evaluate((r) => r.scrollHeight - r.clientHeight), 'the row moves sideways only').toBeLessThanOrEqual(0);
    }
  });
}
