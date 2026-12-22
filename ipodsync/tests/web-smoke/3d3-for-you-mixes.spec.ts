import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// owner, 19-20 Dec (3d3): "…" - "…".
// One app, so the web's Home has them too: a "…" row after the dial and the random picks, before the moods, in the Radio row's tiles; a
// tap opens the mix, and Play plays it. No name or line cut short with "…".
for (const [name, w, h] of [['phone', 360, 800], ['PC', 1280, 900]] as const) {
  test(`3d3: Home has the For You mixes, a mix opens and plays (${name})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    if (new URL(page.url()).pathname === '/') await setupDone(page);
    await page.goto('/');
    const row = page.locator('section.mix-shelf');
    await expect(row.getByRole('heading', { name: 'Mixes for you' })).toBeVisible({ timeout: 30_000 });
    const tiles = row.locator('a.mix-tile');
    expect(await tiles.count()).toBeGreaterThanOrEqual(1);
    await expect(tiles.first().locator('.radio-tag')).toHaveText(/mix/i);
    // after the random picks, before the moods
    // (the picks area sits in Home's header: the row comes after it in the page)
    const gridBox = await page.locator('.htri-grid').first().boundingBox();
    if (gridBox) expect((await row.boundingBox())!.y).toBeGreaterThan(gridBox.y);
    else expect(await page.evaluate(() => { const g = document.querySelector('.htri-grid'), r = document.querySelector('section.mix-shelf'); return !g || !!(g.compareDocumentPosition(r!) & Node.DOCUMENT_POSITION_FOLLOWING); })).toBe(true);
    const moodRow = page.locator('section.mood-shelf');
    if (await moodRow.count()) expect((await moodRow.boundingBox())!.y).toBeGreaterThan((await row.boundingBox())!.y);
    // nothing cut short: no ellipsis and no text wider than its box
    const cut = await row.evaluate((el) => [...el.querySelectorAll('.radio-cover-name, .radio-tile-sub, h2, small')]
      .filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' || e.scrollWidth > e.clientWidth + 1 || (e.textContent ?? '').includes('…')).map((e) => e.textContent));
    expect(cut).toEqual([]);
    await row.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `test-results/3d3-home-${w}.png` });
    const title = (await tiles.first().locator('.radio-cover-name').textContent())!.trim();
    await tiles.first().click();
    await page.waitForURL(/\/made\/foryou/);
    await expect(page.locator('.detail-head h1')).toHaveText(title, { timeout: 15_000 });
    await expect(page.locator('.detail-head .kind-mark')).toHaveAttribute('aria-label', 'Mix');
    expect(await page.locator('.tracks .track').count()).toBeGreaterThan(0);
    await page.screenshot({ path: `test-results/3d3-mix-${w}.png` });
    await page.locator('.detail-play').click();
    await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  });
}
