import { test, expect, Page } from '@playwright/test';

// Found in the 20 Dec audit (3i7): on a phone, a song's menu opened from a row in the middle of a long list sat 250 px above the top of the screen,
// so "Add to playlist" and the song's own name could not be reached. The rows' tip-up animation (moves.css 7C) made each row the box a "fixed"
// menu is placed in, instead of the screen. Every song menu must sit wholly on the screen, wherever its row is.

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForTimeout(1000);
}

for (const [w, h] of [[390, 844], [360, 780], [1440, 900]] as const) {
  test(`a song's menu is wholly on the screen from any row (${w}x${h})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/songs'); await page.waitForTimeout(1500);
    const mores = page.getByRole('button', { name: /^More for / });
    for (const i of [0, 3, 6]) {
      await mores.nth(i).click();
      const menu = page.locator('[role="menu"]').filter({ visible: true }).first();
      await expect(menu).toBeVisible();
      await page.waitForTimeout(500);   // after its opening animation
      const r = (await menu.boundingBox())!;
      expect(r.y, `menu ${i} top`).toBeGreaterThanOrEqual(-1);
      expect(r.y + r.height, `menu ${i} foot`).toBeLessThanOrEqual(h + 1);
      await expect(page.getByRole('menuitem', { name: /^Add to playlist/ }).first()).toBeInViewport();
      await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    }
  });
}
