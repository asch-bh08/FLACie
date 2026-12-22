import { test, expect } from '@playwright/test';

// 3t2 (21 Dec): on Now Playing the artist has a line of its own; the quality is one chip with the sound-wave mark under it, and no source word
test('the artist has its own line, the quality its own chip under it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  await expect(page.locator('.ls-names h2')).toBeVisible();
  await expect(page.locator('.ls-chip-main')).toBeVisible({ timeout: 20_000 });
  const sizes = [[1440, 900], [1024, 768], [844, 390], [390, 844], [320, 568]];
  for (const [width, height] of sizes) {   // the pictures first, so a failure below still leaves them all
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(700);
    await page.screenshot({ path: `test-results/quality-row-${width}.jpg`, type: 'jpeg', quality: 80 });
  }
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(500);
    const at = `${width}x${height}`, chips = page.locator('.ls-chips .ls-chip:visible');
    await expect(page.locator('.ls-from'), at).toHaveCount(0);
    await expect(chips, at).toHaveCount(1);
    await expect(chips.locator('svg'), at).toBeVisible();
    const artist = (await page.locator('.ls-names .ls-artist').boundingBox())!, chip = (await chips.boundingBox())!, heart = await page.locator('.ls-title .ls-heart').boundingBox();   // (on a PC the heart is in the bottom bar)
    expect(chip.y, `${at}: the chip is under the artist`).toBeGreaterThanOrEqual(artist.y + artist.height - 1);
    expect(chip.x + chip.width, `${at}: on the screen`).toBeLessThanOrEqual(width);
    if (heart && chip.y < heart.y + heart.height && heart.y < chip.y + chip.height) expect(chip.x + chip.width, `${at}: clear of the heart`).toBeLessThanOrEqual(heart.x + 1);
    expect(await chips.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), `${at}: whole`).toBe(true);
  }
});
