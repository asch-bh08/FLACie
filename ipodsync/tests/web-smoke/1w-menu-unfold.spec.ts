import { test, expect } from '@playwright/test';

// Menus unfold from the button that opened them and roll back up (owner, 16 Dec, pick B), upwards when the button is below them
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 360, 760]] as const) {
  test(`a song menu unfolds and rolls back up (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.getByRole('button', { name: /^More for / }).first().click();
    const menu = page.locator('.menu.nps:not(.m-ghost)').first();
    await expect(menu).toBeVisible();
    const now = () => menu.evaluate((el) => ({ name: getComputedStyle(el).animationName, up: el.classList.contains('m-up') }));
    // on a PC it grows out of the button that was pressed (owner's pick, 21 Dec, 3m1); a phone width gets a sheet, which comes up from the foot of the screen
    expect((await now()).name).toBe(name === 'PC' ? 'k-from-tap' : 'k-sheet-in');
    await page.waitForTimeout(120);
    await page.screenshot({ path: `test-results/unfold-${name}-mid.png` });
    await page.waitForTimeout(500);
    // done: nothing cut off, every row in, on screen
    expect(await menu.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
    const b = (await menu.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(w + 1);
    await page.screenshot({ path: `test-results/unfold-${name}.png` });
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(page.locator('.m-ghost')).toHaveCount(0, { timeout: 2000 });
  });
}
