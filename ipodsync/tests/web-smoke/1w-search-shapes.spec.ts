import { test, expect } from '@playwright/test';

// Each kind of search result has its own picture: artists round, albums crisp squares, playlists a stack (owner, 16 Dec, search pick A)
test('artists, albums and playlists each have their own shape, under a bigger top result', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/playlists'); await page.waitForTimeout(1500);
  await page.getByRole('textbox', { name: 'New playlist name' }).fill('Harbour nights');
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/\/playlist\//, { timeout: 15_000 });
  for (const w of [1440, 390, 360, 320]) {
    await page.setViewportSize({ width: w, height: w > 1000 ? 900 : 780 });
    await page.goto('/search?q=Brass');
    await expect(page.getByRole('region', { name: 'Top result' })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `test-results/shapes-brass-${w}.png`, fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    const album = page.getByRole('region', { name: 'Albums', exact: true }).locator('.card .cover').first();
    await expect(album).toHaveCSS('border-radius', '6px');
    const hero = (await page.locator('.sr-hero .cover').first().boundingBox())!;
    if (w > 1000) expect(hero.width).toBeGreaterThan(120);
    await page.goto('/search?q=Harbour');
    const list = page.locator('main a.card', { hasText: 'Harbour nights' }).first();
    await expect(list).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    const pic = list.locator('.sr-listpic');
    const b = (await pic.boundingBox())!, c = (await pic.locator('.cover').first().boundingBox())!;
    expect(Math.abs(b.width - b.height)).toBeLessThan(3);
    expect(c.y - b.y).toBeGreaterThan(6);                      // the sheets show above it
    expect(Math.abs(c.y + c.height - b.y - b.height)).toBeLessThan(3);
    await page.screenshot({ path: `test-results/shapes-harbour-${w}.png`, fullPage: true });
    const artist = page.locator('main a.card.artist .cover').first();
    if (await artist.count()) await expect(artist).toHaveCSS('border-radius', '50%');
  }
});
