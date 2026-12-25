import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 1f5 (25 Dec): a long list starts short and the rest opens by a press: Search's songs and Radio's stations found. A station's own page is in
// 3v2-station-search.spec.ts. The smallest phone and a PC.
test.use({ actionTimeout: 10_000 });
const SIZES = [[1440, 900], [320, 700]] as const;
const noSideScroll = () => document.documentElement.scrollWidth <= innerWidth + 1;

test('Search: more than four songs show a few first, and the rest by a press', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/search?q=Lab');   // the mock's eight "Lab" songs: one is the Top result, a few sit with it
    const rows = page.getByRole('region', { name: 'Songs', exact: true }).locator('.track'), more = page.getByTestId('see-all-songs');
    await expect(more).toBeVisible({ timeout: 30_000 });
    const before = await rows.count();
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThanOrEqual(5);
    // (the first copy of the page is replaced as it goes live: pressed again until the press is taken)
    await expect(async () => { if (await more.isVisible()) await more.click(); await expect(more).toHaveCount(0, { timeout: 2_000 }); }).toPass({ timeout: 20_000 });
    await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(8);
    expect(await page.evaluate(noSideScroll)).toBe(true);
  }
});

test('Radio: the stations found show thirty, and all of them by a press', async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page);
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/radio'); await page.locator('html[data-live]').waitFor({ state: 'attached' });
    await page.locator('.radio-find').fill('many');
    const found = page.getByRole('region', { name: 'Search results' }), cards = found.locator('.radio-pop-card'), more = found.locator('.radio-more');
    await expect(cards).toHaveCount(30, { timeout: 30_000 });
    await expect(more).toHaveText('Show all 40');
    await more.click();
    await expect(cards).toHaveCount(40);
    await expect(more).toHaveCount(0);
    expect(await page.evaluate(noSideScroll)).toBe(true);
  }
});
