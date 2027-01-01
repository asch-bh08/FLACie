import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Owner's video, 21 Dec (3o4): switching Playlists / Quick picks on Home left the dial's card empty for a moment (the new dial grew from nothing).
// Now it turns in from three-quarters size, half seen, so the card is never empty.
// heart for a cover and its title in the accent; an album's songs are numbered. The phone's: PageKindTest.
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

test('switching the dial tab never leaves the card empty', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await signIn(page);
  await page.goto('/');
  const picks = page.locator('.htri-tabs [role=tab]', { hasText: 'Quick picks' });
  await expect(picks).toBeEnabled({ timeout: 20_000 });
  // one that isn't open yet: without a playlist Quick picks is, and Radio stands beside it (4m1)
  const other = page.locator('.htri-tabs [role=tab][aria-selected="false"]:enabled').first(); await expect(other).toBeVisible({ timeout: 20_000 });
  // read in the page the moment it starts: on a slow machine it had ended before the test could ask (27 Dec)
  await page.evaluate(() => document.addEventListener('animationstart', (e) => { const el = e.target as HTMLElement; if ((window as any).swapStart || !el.matches?.('.htri-spin.swap')) return; const a = el.getAnimations()[0]; a.pause(); a.currentTime = 0; const cs = getComputedStyle(el), m = new DOMMatrix(cs.transform); (window as any).swapStart = { o: +cs.opacity, a: m.a, b: m.b }; a.play(); }, true));
  await other.click();
  const start = await (await page.waitForFunction(() => (window as any).swapStart, null, { timeout: 15_000 })).jsonValue();
  expect(start.o).toBeGreaterThanOrEqual(0.45);
  expect(Math.hypot(start.a, start.b)).toBeGreaterThanOrEqual(0.7);
});

// The circle turns evenly under the finger (3o4, 26 Dec): no jump as the drag begins, none where going round takes over from going sideways, and no
// jump back. Read from the dial's own place after every step of the pointer, so a slow test machine changes nothing.
for (const [w, h] of [[320, 640], [390, 844], [1440, 900]] as const) {
  test(`the circle follows the pointer evenly at ${w} wide`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: w, height: h });
    await signIn(page);
    await page.goto('/');
    const stage = page.locator('.odial-stage:visible').first();
    await expect(stage.locator('.odial-item').first()).toBeAttached({ timeout: 20_000 });
    // one cover has nowhere to turn to, it only gives: an account with one playlist (another test makes one) shows its Quick picks instead (1 Jan)
    if (await stage.locator('.odial-item').count() < 3) await page.locator('.htri-tabs:visible [role=tab]', { hasText: 'Quick picks' }).click();
    await expect.poll(() => stage.locator('.odial-item').count(), { timeout: 15_000 }).toBeGreaterThan(2);
    await page.waitForTimeout(1500);
    // (one playlist, left behind by another test, is a circle of one cover, which has nothing to turn: then the tab with more of them, 1 Jan)
    for (const tab of ['Quick picks', 'Radio']) { if (await stage.locator('.odial-item').count() >= 5) break; await page.locator('.htri-tabs [role=tab]', { hasText: tab }).click(); await page.waitForTimeout(1500); }
    expect(await stage.locator('.odial-item').count()).toBeGreaterThanOrEqual(5);
    await stage.scrollIntoViewIfNeeded();
    const box = (await stage.boundingBox())!;
    const dial = () => stage.evaluate((el: any) => ({ p: el._odial.p as number, cx: el._odial.cx as number, cy: el._odial.cy as number, R: el._odial.rx as number, cd: el._odial.cd as number }));
    const g = await dial(), at = (deg: number): [number, number] => [box.x + g.cx + g.R * Math.cos(deg * Math.PI / 180), box.y + g.cy + g.R * Math.sin(deg * Math.PI / 180)];
    // a straight swipe over the top, and round the right side from the top to under the middle and back up
    const across = Array.from({ length: 40 }, (_, i): [number, number] => [box.x + g.cx - 60 + i * 3, box.y + g.cd * .62]);
    const low = Math.min(50, Math.asin(Math.min(1, (box.height - g.cy - 4) / g.R)) * 180 / Math.PI);
    const ring = Array.from({ length: 60 }, (_, i) => at(low - i * 2)).concat(Array.from({ length: 60 }, (_, i) => at(low - 118 + i * 2)));
    for (const path of [across, ring]) {
      await page.waitForTimeout(900);
      await page.mouse.move(...path[0]); await page.mouse.down();
      const ps = [(await dial()).p];
      for (const [x, y] of path.slice(1)) { await page.mouse.move(x, y); ps.push((await dial()).p); }
      await page.mouse.up();
      const steps = ps.slice(1).map((p, i) => Math.abs(p - ps[i])), px = Math.max(...path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1])));
      console.log(`3o4 ${w}: biggest step ${Math.max(...steps).toFixed(3)} covers for ${px.toFixed(1)} px, turned ${(Math.max(...ps) - Math.min(...ps)).toFixed(2)}`);
      expect(Math.max(...ps) - Math.min(...ps)).toBeGreaterThan(.8);
      expect(Math.max(...steps)).toBeLessThanOrEqual(px / g.cd * 1.1);
    }
  });
}
