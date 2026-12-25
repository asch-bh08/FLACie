import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 3c1 (owner, 19 Dec): "…": a double tap on the cover skips
// (left half back 10 s, right half on 10 s) with a flash on that side, and does not pause; one tap still plays/pauses
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
async function playSomething(page: Page) {
  await page.goto('/artist/Hires%20Lab');
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
}


test('3c1: double tap on the cover skips by side, one tap still pauses', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await playSomething(page);
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  const cover = page.locator('.ls-cover').first();
  await expect(cover).toBeVisible();
  // measured once Now Playing has opened: it grows out of the bar, and taps aimed at the half-grown cover land beside it
  let b = (await cover.boundingBox())!;
  await expect.poll(async () => { const was = b; b = (await cover.boundingBox())!; return b.width > 200 && Math.abs(b.x - was.x) + Math.abs(b.y - was.y) + Math.abs(b.width - was.width) < 1; }, { intervals: [200] }).toBe(true);
  const label = () => cover.getAttribute('aria-label');
  const before = await label();
  // every tag that shows, noted as it comes: it is there for 0.7 s, and a busy machine looked too late (25 Dec)
  await page.evaluate(() => { const w = window as any; w.tags = []; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n instanceof HTMLElement && n.matches('.ls-skipflash')) { const c = n.closest('.ls-cover')!.getBoundingClientRect(), t = n.getBoundingClientRect(); w.tags.push({ side: n.classList.contains('back') ? 'back' : 'on', text: n.textContent, left: t.left + t.width / 2 < c.left + c.width / 2, seen: t.width > 20 }); } }).observe(document.body, { childList: true, subtree: true }); });
  const tags = () => page.evaluate(() => (window as any).tags);
  await page.mouse.dblclick(b.x + b.width * .8, b.y + b.height / 2);
  await expect.poll(tags).toEqual([{ side: 'on', text: '10 s  ▶▶', left: false, seen: true }]);
  await page.waitForTimeout(500);
  expect(await label()).toBe(before);   // not paused or started
  await page.waitForTimeout(600);
  await page.mouse.dblclick(b.x + b.width * .2, b.y + b.height / 2);
  await expect.poll(async () => (await tags())[1]).toEqual({ side: 'back', text: '◀◀  10 s', left: true, seen: true });
  await page.waitForTimeout(1000);
  await expect(page.locator('.ls-skipflash')).toHaveCount(0);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect.poll(label, { timeout: 3000 }).not.toBe(before);   // one tap still plays/pauses
});
