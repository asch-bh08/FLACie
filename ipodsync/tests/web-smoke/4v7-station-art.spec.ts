import { test, expect, type Page } from '@playwright/test';

// Station pictures (4v7, mockup station-art B): one drawn family for every station and mix; a DAB station's own picture only when it is
// roughly square and large enough. The stations are mock-jellyfin.mjs's (Lab Paris Jazz has a square picture, Lab Rock USA a wide banner).
test.use({ locale: 'en-GB' });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

for (const [w, h] of [[1440, 900], [390, 844], [320, 700]] as const) {
  test(`station pictures (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/radio');
    // a mix: drawn, its name in the picture
    const mix = page.getByTestId('radio-stations').locator('.radio-tile').first();
    await expect(mix.locator('.station-pic > svg')).toBeVisible({ timeout: 20_000 });
    expect((await mix.locator('.station-pic svg text').allTextContents()).join(' ')).toContain('Radio');
    // a genre with both kinds of picture in it
    await page.getByRole('radio', { name: 'Jazz' }).click();
    const card = (name: string) => page.getByRole('list', { name: 'DAB stations' }).getByRole('button', { name: `Play ${name}` });
    await expect(card('Lab Paris Jazz')).toBeVisible({ timeout: 20_000 });
    const popular = page.locator('.radio-pop-card', { hasText: 'Lab FM London' }).first();
    await expect(popular.locator('.station-pic > svg')).toBeVisible();
    await expect(popular.locator('.station-own')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    // the station's own picture: shown when square, hidden when a banner
    await page.getByRole('radio', { name: 'All' }).click();
    await page.locator('.radio-find').fill('lab paris');
    const found = page.locator('.radio-found .station-own');
    await expect(found).toHaveClass(/ok/, { timeout: 20_000 });
    await expect(found).toHaveCSS('opacity', '1');
    await page.locator('.radio-find').fill('lab rock');
    await expect(page.locator('.radio-found .radio-pop-name')).toHaveText('Lab Rock USA', { timeout: 20_000 });
    await expect.poll(() => page.locator('.radio-found .station-own').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(400);
    await expect(page.locator('.radio-found .station-own')).toHaveCSS('opacity', '0');
    await page.screenshot({ path: `test-results/shots/4v7-${w}.png` });
  });
}
