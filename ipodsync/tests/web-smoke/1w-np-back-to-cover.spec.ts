import { test, expect } from '@playwright/test';

// 3t4 (21 Dec): on a phone, the small cover on Now Playing's Visualisers, Info and Lyrics pages goes back to the big cover, and grows into it
test('a phone: the small cover goes back to Now Playing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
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
  await page.waitForTimeout(600);
  for (const name of ['Visualisers', 'Info', 'Lyrics']) {
    await page.locator('.np').getByRole('button', { name, exact: true }).filter({ visible: true }).first().click();
    await expect(page.locator('.ls.panel-open')).toHaveCount(1);
    await page.waitForTimeout(500);
    const small = page.locator('.ls-side-cover'), box = (await small.boundingBox())!;
    expect(box.width, name).toBeGreaterThanOrEqual(44);
    await small.click();
    await expect(page.locator('.ls.panel-open'), name).toHaveCount(0);
    await expect(page.locator('.ls-names h2')).toBeVisible();
    await expect(page.locator('.ls-cover-fly'), 'the flying picture goes away').toHaveCount(0, { timeout: 3000 });
  }
});
