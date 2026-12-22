import { test, expect, Page } from '@playwright/test';

// 22 Dec, 3g1: the player opens at once with a long queue, and a page the server has already drawn arrives once, not twice.

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test('a long queue: the player opens with its first rows, and scrolling brings the rest', async ({ page }) => {
  // (looped: the mock's songs last 3 s, and each one ending would take a row off the queue)
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(1500);
  await page.locator('.track-main').first().click();
  await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  const rows = page.locator('.np .upnext .q-item:not(.q-played)');
  await expect(rows.first()).toBeVisible();
  const total = Number((await page.locator('.np .q-next-head').textContent())!.match(/(\d+)/)![1]);
  test.skip(total <= 40, `only ${total} songs in this queue`);
  await page.waitForTimeout(1500);
  expect(await rows.count()).toBe(40);
  // straight to the foot, again and again: never stuck on a short list
  const want = Math.min(total, 300);
  await expect.poll(async () => { await page.locator('.np .ls-panel').evaluate((p) => { p.scrollTop = p.scrollHeight; }); return rows.count(); }, { timeout: 30_000 }).toBeGreaterThanOrEqual(want);
  await expect(page.locator('.np .q-mark')).toHaveCount(0);
});

test('the little bars of the playing song move without the page being laid out', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/songs'); await page.waitForTimeout(1000);
  const h = await page.evaluate(async () => {
    const e = document.createElement('em'); e.className = 'eq on'; e.innerHTML = '<i></i><i></i><i></i>'; document.querySelector('main')!.append(e);
    const bar = e.firstElementChild as HTMLElement, seen: number[] = [], own = new Set<number>();
    for (let i = 0; i < 60; i++) { await new Promise((r) => requestAnimationFrame(r)); seen.push(bar.getBoundingClientRect().height); own.add(bar.offsetHeight); }
    return { min: Math.min(...seen), max: Math.max(...seen), own: own.size };
  });
  expect(h.own).toBe(1);
  expect(h.max).toBeGreaterThan(h.min + 6);
  expect(h.max).toBeLessThanOrEqual(16.5); expect(h.min).toBeGreaterThan(3.5);
});

test('a page the server drew arrives once: it never goes away again', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.addInitScript(() => {
    const log: number[] = (window as any).__seen = [];
    const f = () => {
      let e = document.querySelector('main.content .tracks .track');
      if (e) { let o = 1; for (let x: Element | null = e; x; x = x.parentElement) o *= +getComputedStyle(x).opacity; log.push(o); }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await page.goto('/search?q=lab'); await page.waitForTimeout(4000);
  const seen = await page.evaluate(() => (window as any).__seen as number[]);
  expect(seen.length).toBeGreaterThan(10);
  expect(seen[seen.length - 1]).toBeGreaterThan(.98);
  // once half seen, never back to (nearly) nothing
  const half = seen.findIndex((o) => o > .5);
  expect(Math.min(...seen.slice(half))).toBeGreaterThan(.4);
});
