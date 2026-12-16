import { test, expect, Page } from '@playwright/test';

// Now Playing is pulled down into the bar little by little, and springs back when let go early (owner, 16 Dec, 1u3)
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 390, 844]] as const) {
  test(`Now Playing shrinks with the pull (${name})`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester');
    await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.locator('.track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    const np = page.locator('.np.ls');
    await expect(np).toBeVisible();
    await np.getByRole('button', { name: 'Pause' }).first().click();
    await page.waitForTimeout(1000);
    const c = (await page.locator('.np .np-cover').first().boundingBox())!, x = c.x + c.width / 2, y = c.y + 60;
    const top = () => np.evaluate((e) => Math.round(e.getBoundingClientRect().top));
    // a short pull: part of the way, and back open when let go
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30); await page.mouse.move(x, y + 130, { steps: 5 });
    const a = await top(); expect(a).toBeGreaterThan(40); expect(a).toBeLessThan(h * 0.4);
    await page.mouse.move(x, y + 180, { steps: 3 });
    expect(await top()).toBeGreaterThan(a);
    await page.mouse.up();
    await expect.poll(top).toBe(0);
    await expect(np).toBeVisible();
    await expect(np.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();   // the pull was not a press on the cover
    // a long one: into the bar, and closed
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + 30); await page.mouse.move(x, y + 330, { steps: 8 });
    await page.screenshot({ path: `test-results/pull-${name}.png` });
    await page.mouse.up();
    await expect(np).toHaveCount(0);
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect(page.locator('.np.ls:not(.closing)')).toBeVisible();
  });
}
