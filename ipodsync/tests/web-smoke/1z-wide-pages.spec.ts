import { test, expect, Page } from '@playwright/test';

// Item 11 (owner, 30 Nov: "why wasted space"): on a wide screen no page leaves an empty half: the content runs across the middle of the
// room beside the side menu, not in a narrow column at its left with a band of nothing on the right.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

for (const [w, h] of [[1440, 900], [1920, 1080], [2560, 1440]] as const) {
  test(`settings-style pages use the width at ${w}x${h}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    for (const path of ['/settings', '/account', '/dashboard', '/devices', '/jam', '/import']) {
      await page.goto(path); await page.waitForTimeout(1200);
      // the room beside the side menu, and how far the page's content reaches into it on each side
      const r = await page.evaluate(() => {
        const main = document.querySelector('main, .main, .content') as HTMLElement | null;
        const room = (main ?? document.body).getBoundingClientRect();
        const sp = document.querySelector('.sp') as HTMLElement | null;
        if (!sp) return null;
        let left = Infinity, right = -Infinity;
        for (const el of sp.querySelectorAll('*')) {
          const b = (el as HTMLElement).getBoundingClientRect();
          if (b.width < 4 || b.height < 4 || (el as HTMLElement).offsetParent === null) continue;
          left = Math.min(left, b.left); right = Math.max(right, b.right);
        }
        return { roomL: room.left, roomR: room.right, left, right };
      });
      if (!r) continue;
      const emptyRight = r.roomR - r.right, emptyLeft = r.left - r.roomL, room = r.roomR - r.roomL;
      // no band of nothing bigger than a quarter of the room on one side only
      expect(emptyRight - emptyLeft, `${path}: empty right ${Math.round(emptyRight)} vs left ${Math.round(emptyLeft)} of ${Math.round(room)}`).toBeLessThan(room / 4);
    }
  });
}
