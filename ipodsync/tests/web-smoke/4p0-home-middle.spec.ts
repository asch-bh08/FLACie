import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4p0 (27 Dec): on a PC Home's half circle stands on one line with the bar's Play button, at every width, with the side menu open and shut. It stood 40 to 160 px to the
// right of it (the page starts beside the menu), and up to 270 px to the left in a narrower window.
test("4p0: Home's half circle stands over the bar's Play button, the side menu open or shut", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/'); await setupDone(page);
  await page.locator('.htri-sel .track-main').first().click(); await expect(page.locator('section.player')).toBeVisible({ timeout: 20_000 });
  const at = () => page.evaluate(() => {
    const mid = (e?: Element | null) => { const r = e!.getBoundingClientRect(); return r.left + r.width / 2; }, box = (s: string) => document.querySelector(s)!.getBoundingClientRect(), d = box('.htri-dial'), m = box('.htri-mid'), g = box('.htri-grid');
    const play = [...document.querySelectorAll('section.player .bar button')].find((b) => /^(Play|Pause)$/.test(b.getAttribute('aria-label') ?? ''));
    const acts = [...document.querySelectorAll('.htri-acts.under > *')].filter((x) => (x as HTMLElement).offsetParent).map((x) => x.getBoundingClientRect()), beside = innerWidth >= 1280;
    return { off: Math.round((mid(document.querySelector('.htri-dial .odial-stage')) - mid(play)) * 10) / 10, lapped: d.right > m.left || (beside && g.right > d.left), out: Math.max(...acts.map((a) => a.right)) > d.right + 1, songs: Math.round(m.width), picks: Math.round(g.width), wide: document.documentElement.scrollWidth > innerWidth + 1 };
  });
  const bad: string[] = [];
  for (const shut of [false, true]) {
    if (shut) { await page.setViewportSize({ width: 1440, height: 900 }); await page.locator('button.top-burger').click(); await expect(page.locator('.app.collapsed')).toHaveCount(1); }
    for (const [w, h] of [[960, 700], [1024, 768], [1100, 760], [1180, 820], [1280, 720], [1366, 768], [1440, 900], [1536, 864], [1920, 1080], [2560, 1440]]) {
      await page.setViewportSize({ width: w, height: h });
      let a = await at(); for (let i = 0; i < 12; i++) { await page.waitForTimeout(200); const b = await at(), same = JSON.stringify(a) === JSON.stringify(b); a = b; if (same && i) break; }
      if (Math.abs(a.off) > 2 || a.lapped || a.out || a.wide || a.songs < 260 || a.picks < 185) bad.push(`${shut ? 'shut' : 'open'} ${w}x${h}: ${JSON.stringify(a)}`);
    }
  }
  expect(bad.join('\n')).toBe('');
});
