import { test, expect, Page } from '@playwright/test';

// Item 28 (owner, 30 Nov): a mouse drag moves a sideways row the way a swipe does on the phone, and the drag is not a click on what it started on.
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
}

test('a mouse drag scrolls a sideways row and opens nothing', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1000, height: 800 });
  await signIn(page);
  let found = null as null | { x: number; y: number; id: string };
  for (const path of ['/', '/search', '/albums', '/artists']) {
    await page.goto(path); await page.waitForTimeout(2000);
    found = await page.evaluate(() => {
      for (const el of document.querySelectorAll('main *')) {
        const e = el as HTMLElement, cs = getComputedStyle(e);
        if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && e.scrollWidth > e.clientWidth + 350 && e.offsetParent) {
          const r = e.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight) { e.scrollIntoView({ block: 'center' }); }
          const r2 = e.getBoundingClientRect();
          e.dataset.dragTest = '1';
          return { x: r2.left + r2.width * 0.8, y: r2.top + r2.height / 2, id: e.className };
        }
      }
      return null;
    });
    // still the same row, as long, a moment later (Home's rows of loading cards make way for the real ones)
    if (found) { await page.waitForTimeout(1500); if (await page.locator('[data-drag-test="1"]').evaluateAll((l) => l.length === 1 && l[0].scrollWidth > l[0].clientWidth + 350)) break; found = null; }
  }
  expect(found, 'a sideways row on one of the pages').not.toBeNull();
  const row = page.locator('[data-drag-test="1"]');
  const before = await row.evaluate((e) => e.scrollLeft);
  const url = page.url();
  await page.mouse.move(found!.x, found!.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(found!.x - i * 30, found!.y);
  await page.mouse.up();
  await page.waitForTimeout(800);
  const after = await row.evaluate((e) => e.scrollLeft);
  const now = await row.evaluate((e) => [e.scrollWidth, e.clientWidth, getComputedStyle(e).scrollSnapType, document.elementFromPoint(e.getBoundingClientRect().left + 40, e.getBoundingClientRect().top + 40)?.className]);
  expect(after, `${found!.id} on ${url}: ${before} to ${after}, ${JSON.stringify(now)}, pressed at ${found!.x},${found!.y}`).toBeGreaterThan(before + 150);
  expect(page.url()).toBe(url);
});
