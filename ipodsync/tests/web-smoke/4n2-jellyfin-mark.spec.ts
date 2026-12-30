import { test, expect, Page } from '@playwright/test';

// 4n2: a song's source "Jellyfin" is shown by its mark alone; the word stays as the accessible name
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

for (const w of [390, 1024, 1440, 2560]) {
  test(`at ${w} px: song rows and the Library tile show Jellyfin's mark, not the word`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: w < 500 ? 844 : 900 });
    await signIn(page);
    await page.goto('/songs?source=jellyfin');
    const row = page.locator('.track').first();
    await expect(row).toBeVisible();
    // (one label since 4u6: the mark in front, the quality beside it, at every width)
    const label = row.locator('.s-lb:visible').first();
    await expect(label).toHaveAccessibleName(/^Jellyfin/);
    expect(await label.locator('.s-lb-i.jf').evaluate((e) => { const c = getComputedStyle(e, '::before'); return c.maskImage || c.webkitMaskImage; })).toContain('data:image/svg');
    expect(await row.innerText()).not.toMatch(/jellyfin/i);
    await page.waitForTimeout(1200);   // the page's rows have risen in, for the picture
    await page.screenshot({ path: test.info().outputPath(`songs-${w}.png`) });
    await page.goto('/library');
    const tile = page.locator('a.lib-tile[href="/songs?source=jellyfin"]');
    await expect(tile).toHaveAccessibleName(/Jellyfin/);
    await expect(tile.locator('b .sr-only')).toHaveText('Jellyfin');   // read out, not drawn
    await expect(tile.locator('.lib-glyph svg')).toBeVisible();
  });
}
