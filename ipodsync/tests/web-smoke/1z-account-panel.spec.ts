import { test, expect, Page } from '@playwright/test';

// The account panel (owner, 30 Nov: "…"): a panel from the right on a PC, from the top on a phone; a tap outside closes it.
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


for (const [name, w, h, side] of [['PC 1440x900', 1440, 900, 'right'], ['phone 390x844', 390, 844, 'top']] as const) {
  test(`the account panel opens from the ${side} and closes on a tap outside (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.locator('.avatar-btn').click();
    const menu = page.locator('.account-menu.am-more');
    await expect(menu).toBeVisible();
    // measured once it stands: on a slow machine it was still growing after a fixed 400 ms (895.65 of 900 high)
    await page.waitForTimeout(100); await menu.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished.catch(() => {}))));
    await expect.poll(async () => { const a = JSON.stringify(await menu.boundingBox()); await page.waitForTimeout(120); return a === JSON.stringify(await menu.boundingBox()); }).toBe(true);
    const b = (await menu.boundingBox())!;
    if (side === 'right') { expect(Math.round(b.x + b.width)).toBeGreaterThanOrEqual(w - 1); expect(b.height).toBeGreaterThan(h - 4); expect(b.width).toBeLessThan(420); }
    else { expect(b.y).toBeLessThanOrEqual(1); expect(b.width).toBeGreaterThan(w - 2); expect(b.height).toBeLessThan(h); }
    // the page is still there behind it, and Sign out is in it
    await expect(menu.getByRole('menuitem', { name: /Sign out/ })).toBeVisible();
    await page.screenshot({ path: `test-results/shots/web-account-${w}.png` });
    await page.mouse.click(side === 'right' ? 40 : w / 2, h - 40);
    await expect(menu).toHaveCount(0);
    // a shortcut opens its page and the panel goes (4a2)
    { await page.locator('.avatar-btn').click(); await menu.getByRole('menuitem', { name: 'Radio' }).click(); await page.waitForURL('**/radio'); await expect(page.locator('.account-menu:not(.m-ghost)')).toHaveCount(0); }
  });
}
