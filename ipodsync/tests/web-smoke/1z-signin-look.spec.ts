import { test, expect } from '@playwright/test';

// The sign-in in the new look (owner, 30 Nov): the title in the type roles, a frosted card, every control on screen at a PC and a phone size.
for (const [w, h] of [[1440, 900], [390, 844], [320, 640]] as const) {
  test(`sign-in: the new look fits (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Your music, everywhere/ })).toBeVisible();
    const size = await page.locator('.login-title').evaluate((e) => getComputedStyle(e).fontSize);
    expect(size).toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--k-type-title').trim()));
    // it says where the music is: the Jellyfin card, picked, and the button names it (owner, 5 Dec)
    await expect(page.locator('.login-src .src.on')).toContainText('Jellyfin');
    await expect(page.locator('#qc-start')).toContainText('Jellyfin');
    const card = (await page.locator('.login-src').boundingBox())!;
    expect(card.x + card.width).toBeLessThanOrEqual(w);
    const qc = (await page.locator('#qc-start').boundingBox())!;
    expect(qc.x).toBeGreaterThanOrEqual(0); expect(qc.x + qc.width).toBeLessThanOrEqual(w); expect(qc.height).toBeGreaterThanOrEqual(48);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `C:/FLACie/docs/screens-b149/web-signin-${w}.png` });
  });
}
