import { test, expect } from '@playwright/test';

// 2e7 (owner, 18 Dec): "remove the spectrum visualiser underlines to switch as there already a title with arrows to switch".
// The names under the graph are off the screen (still there for screen readers); the title's arrows move between the graphs.
for (const [name, w, h] of [['PC', 1440, 900], ['phone', 320, 700]] as const) {
  test(`no names under the graph, the arrows switch (${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/login');
    await page.locator('#jf-form summary').click();
    await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
    await page.locator('#jf-form button[type="submit"]').click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.goto('/songs'); await page.waitForTimeout(1500);
    await page.locator('.track-main').first().click();
    await page.locator('.player [aria-label="Open Now Playing"]').first().click();
    await expect(page.locator('.np.ls')).toBeVisible(); await page.waitForTimeout(800);
    await page.locator('.np [aria-label^="Visualiser"]:visible').first().click();
    await page.getByRole('region', { name: 'Visualisers' }).getByRole('button', { name: 'Dust', exact: true }).last().click();
    const strip = await page.locator('.graph-tabs').first().boundingBox();
    expect(strip && strip.height).toBeLessThanOrEqual(1);
    const title = page.locator('.gs-step.next').first().locator('xpath=..');
    const before = await title.innerText();
    await page.locator('.gs-step.next:visible').first().click(); await page.waitForTimeout(600);
    expect(await title.innerText()).not.toBe(before);
    await page.screenshot({ path: `test-results/2e7-graph-${name}.png` });
  });
}
