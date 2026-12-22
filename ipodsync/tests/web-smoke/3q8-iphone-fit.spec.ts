import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3q8 (22 Dec), FLACie from an iPhone's or iPad's home screen: no sideways scroll, and no button under the notch, the home bar or the rounded sides.
// The room the device keeps for itself is made here in Chromium (the same env(safe-area-inset-*) Safari fills in).
type Edges = { top: number; bottom: number; left: number; right: number };
const devices: [string, number, number, Edges][] = [
  ['iPhone', 393, 852, { top: 59, bottom: 34, left: 0, right: 0 }],
  ['iPhone on its side', 852, 393, { top: 0, bottom: 21, left: 59, right: 59 }],
  ['big iPhone on its side', 956, 440, { top: 0, bottom: 21, left: 62, right: 62 }],
  ['iPad', 834, 1194, { top: 24, bottom: 20, left: 0, right: 0 }],
  ['iPad on its side', 1194, 834, { top: 24, bottom: 20, left: 0, right: 0 }],
];

/** What can be tapped now and whose middle lies in the device's own room. Things that scroll are left out: they can be moved clear. */
const covered = (page: Page, e: Edges) => page.evaluate((e) => {
  const W = innerWidth, H = innerHeight, bad: string[] = [];
  for (const el of document.querySelectorAll('button, a[href], input, [role="slider"]')) {
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > W || y > H) continue;
    const hit = document.elementFromPoint(x, y); if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
    const side = x < e.left || x > W - e.right;
    let fixed = false, scrolls = false;
    for (let p: Element | null = el; p && p !== document.documentElement; p = p.parentElement) {
      const s = getComputedStyle(p); if (s.position === 'fixed') fixed = true;
      if (!fixed && /auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) scrolls = true;
    }
    if (side || ((y < e.top || y > H - e.bottom) && fixed && !scrolls)) bad.push(`${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || el.className} at ${Math.round(x)},${Math.round(y)}`);
  }
  return bad;
}, e);

for (const [name, width, height, edges] of devices) {
  test(`${name}: every page clear of the device's own edges, and the player too`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setSafeAreaInsetsOverride' as any, { insets: edges } as any);
    await signIn(page);
    await page.goto('/songs');
    expect(await page.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;height:env(safe-area-inset-bottom)'; document.body.append(d); const h = d.offsetHeight; d.remove(); return h; })).toBe(edges.bottom);
    await page.locator('.track button.track-main').first().click();
    await expect(page.locator('.player button[aria-label^="Pause"]').first()).toBeAttached();
    const wrong: string[] = [];
    for (const p of ['/songs', '/', '/search', '/albums', '/playlists', '/settings']) {
      await page.goto(p); await page.waitForTimeout(700);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) wrong.push(`${p}: scrolls sideways`);
      for (const b of await covered(page, edges)) wrong.push(`${p}: ${b}`);
    }
    await page.goto('/songs');
    await page.locator('.track button.track-main').first().click();
    await page.locator('.player .bar-song').click();
    await expect(page.locator('.ls')).toBeVisible();
    await page.waitForTimeout(900);
    for (const b of await covered(page, edges)) wrong.push(`full-screen player: ${b}`);
    wrong.push(...await page.evaluate(() => {
      const all = [...document.querySelectorAll('.ls-top button, .ls-transport button, .ls-dock button, .ls-actions button')].filter((e) => (e as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true } as any))
        .map((e) => ({ n: e.getAttribute('aria-label') || e.className, b: e.getBoundingClientRect() })).filter(({ b }) => b.width > 2 && b.height > 2);
      return all.flatMap((x, i) => all.slice(i + 1).filter((y) => x.b.left < y.b.right - 1 && y.b.left < x.b.right - 1 && x.b.top < y.b.bottom - 1 && y.b.top < x.b.bottom - 1).map((y) => `full-screen player: ${x.n} on ${y.n}`));
    }));
    if (width > height && height < 500) await page.screenshot({ path: `test-results/shots/${name.replace(/ /g, '-')}.jpg`, type: 'jpeg', quality: 85 });
    expect(wrong.join('\n')).toBe('');
  });
}
