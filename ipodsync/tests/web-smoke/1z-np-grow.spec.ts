import { test, expect, type Page } from '@playwright/test';

// Now Playing opens out of what was pressed (owner, 17 Dec, 1x3: "why does the nowplaying open form the bar not up to fill but form the corner and then why
// does opeoing iyt form the chip oepn it form the bottom up"). The opening is held still at a few moments and looked at: a busy PC draws only some of it
async function play(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.evaluate(() => { localStorage.removeItem('flacie.dock'); localStorage.setItem('flacie.barSwipeHint', '1'); });
  await page.goto('/songs'); await page.waitForTimeout(1500);
  await page.locator('.track-main').first().click();
  await page.locator('.player').getByRole('button', { name: 'Pause' }).first().click();   // the test songs last 3 s
  await page.waitForTimeout(900);
}
/** Holds the opening at `ms` as soon as the player is there. */
const hold = (page: Page) => page.evaluate(() => { (window as any).held = new Promise<void>((res) => {
  const look = () => { const np = document.querySelector('.np'); const a = np?.getAnimations({ subtree: true }).filter((x) => !(x instanceof CSSAnimation) && !(x instanceof CSSTransition)) ?? [];
    if (!a.length) { requestAnimationFrame(look); return; } for (const x of a) x.pause(); (window as any).anims = a; res(); }; look(); }); });
const at = (page: Page, ms: number) => page.evaluate(async (t) => { await (window as any).held; for (const x of (window as any).anims) x.currentTime = t;
  const np = document.querySelector('.np')!, clip = getComputedStyle(np).clipPath, n = np.getBoundingClientRect(), v = /inset\(([^r)]*)/.exec(clip)?.[1].trim().split(/\s+/).map(parseFloat) ?? [0];
  const [a, b = a, c = a, d = b] = v, k = document.querySelector('.np .np-cover')!.getBoundingClientRect();
  return { l: n.left + d, t: n.top + a, r: n.right - b, b: n.bottom - c, cover: { x: k.left, y: k.top, w: k.width } }; }, ms);

for (const [name, w, h] of [['PC', 1920, 1080], ['phone', 390, 844]] as const) {
  for (const from of ['bar', 'chip'] as const) {
    test(`Now Playing grows out of the ${from} (${name})`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width: w, height: h });
      await play(page);
      if (from === 'chip') { await page.locator('.player .bar-tuck-key').focus(); await page.keyboard.press('Enter'); await expect(page.locator('.top-chip')).toBeVisible(); await page.waitForTimeout(900); }
      const src = from === 'bar' ? page.locator('.player .bar') : page.locator('.top-chip'), box = (await src.boundingBox())!;
      const pic = (await (from === 'bar' ? page.locator('.player .bar-song .cover') : page.locator('.top-chip .cover')).boundingBox())!;
      await hold(page);
      await (from === 'bar' ? page.locator('.player .bar-song') : src).click();
      const s = await at(page, 0);
      // it starts exactly where the bar or the chip is, with the cover on its little one
      for (const [got, want] of [[s.l, box.x], [s.t, box.y], [s.r, box.x + box.width], [s.b, Math.min(h, box.y + box.height)]]) expect(Math.abs(got - want)).toBeLessThan(3);
      expect(Math.abs(s.cover.x - pic.x)).toBeLessThan(6); expect(Math.abs(s.cover.y - pic.y)).toBeLessThan(6); expect(Math.abs(s.cover.w - pic.width)).toBeLessThan(6);
      for (const ms of [60, 130, 200, 280, 400]) { const m = await at(page, ms); await page.screenshot({ path: `test-results/shots/grow-${from}-${name}-${ms}.png` }); if (ms === 200) { expect(m.r - m.l).toBeGreaterThan(box.width - 2); expect(m.b - m.t).toBeGreaterThan(box.height * 1.5); expect(m.cover.w).toBeGreaterThan(pic.width); } }
      await page.evaluate(() => { for (const x of (window as any).anims) x.finish(); });
      const e = await at(page, 560); expect([Math.round(e.l), Math.round(e.t), Math.round(e.r)]).toEqual([0, 0, w]);
      await expect(page.locator('html')).not.toHaveClass(/np-growing/);
      // open, and it stays open without a second opening
      expect(await page.locator('.np').evaluate((x) => x.getAnimations().filter((a) => a instanceof CSSAnimation).length)).toBe(0);
    });
  }
}
