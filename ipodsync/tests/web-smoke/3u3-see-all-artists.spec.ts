import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner's screenshot, 21 Dec (3u3): "…" (See all) drew each artist as a flat oval, 145 x 40 px ("UFOs").
// Every artist picture there is a circle: as tall as it is wide.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}

for (const width of [1440, 390]) {
  test(`See all artists: round pictures, not ovals (${width} px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await signIn(page);
    await page.goto('/all/artists');
    const covers = page.locator('.see-all-grid .card.artist .cover');
    await covers.first().waitFor();
    const boxes = await covers.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height }; }));
    expect(boxes.length).toBeGreaterThan(0);
    for (const b of boxes) { expect(b.w).toBeGreaterThan(60); expect(Math.abs(b.w - b.h)).toBeLessThan(2); }
  });
}
