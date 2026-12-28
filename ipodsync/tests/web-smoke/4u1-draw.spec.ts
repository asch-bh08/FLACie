import { test, expect, type Page } from '@playwright/test';

// A page that is there stays there (4u1, 28 Dec): what the server drew is not taken away again by a script or a list that comes later.
async function signIn(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

for (const [url, parts] of [['/library', 'main .lib-tile, main .lib-section'], ['/settings', 'main .sp > .panel']])
test(`the scripts come late: ${url} drawn before them does not go away to arrive again`, async ({ page }) => {
  await signIn(page);
  await page.route(/\/(page|motion)[^/]*\.js/, async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue(); });
  // every frame: how faint the faintest box in sight is
  await page.addInitScript((parts) => {
    const seen: number[][] = (window as any).__seen = [];
    const look = () => {
      const all = [...document.querySelectorAll(parts)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.top < innerHeight * .6; });
      let o = 1; for (const e of all) { let mine = 1; for (let x: Element | null = e; x; x = x.parentElement) mine *= Number(getComputedStyle(x).opacity); o = Math.min(o, mine); }
      if (all.length) seen.push([Math.round(performance.now()), o]);
      if (performance.now() < 8000) requestAnimationFrame(look);
    }; look();
  }, parts);
  await page.setViewportSize({ width: 1440, height: 1800 });   // (Settings has its list of sections above the first card since 4n1)
  await page.goto(url);
  await page.locator('html[data-live]').waitFor({ state: 'attached', timeout: 20_000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => (window as any).__seen as number[][]), rest = seen.at(-1)![1], there = seen.findIndex(([, o]) => o > rest - .01);   // (a tall card half under the window's edge rests a little faint: it rises in as it is scrolled to)
  expect(rest, 'to be read as it rests').toBeGreaterThan(.5);
  expect(seen[there][0], 'before the scripts were there').toBeLessThan(1200);
  expect(seen.slice(there).filter(([, o]) => o < rest - .1), 'moments it was faint again').toEqual([]);
});

test('Radio opened again has the live stations in its first answer, so nothing under them is pushed down', async ({ page }) => {
  await signIn(page);
  await page.goto('/radio');
  await expect(page.locator('.st-row').first()).toBeVisible({ timeout: 30_000 });
  const first = await (await page.request.get('/radio')).text();
  expect(first).toContain('class="st-row"');
  expect(first.indexOf('class="st-row"')).toBeLessThan(first.indexOf('aria-label="Popular stations"'));
});
