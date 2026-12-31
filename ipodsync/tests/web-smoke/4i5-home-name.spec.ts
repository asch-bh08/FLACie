import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4i5 (24 Dec), 4y8 (31 Dec): the name of what is chosen, with what it is, stands over its songs with Show all on its line: beside the half circle on a wide window,
// where the greeting over it is the biggest line, and under the buttons on a phone, which has a small greeting on top, over the tabs.
test('4i5: the chosen one is named over its songs, the greeting is big beside it and small on a phone', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/'); await setupDone(page);
  await expect(page.locator('.htri-acts.under .htri-shuf')).toBeVisible({ timeout: 20_000 }); await expect(page.locator('.htri-title')).toHaveCount(1);
  const read = () => page.evaluate(() => {
    for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { }
    const seen = (q: string) => [...document.querySelectorAll(q)].filter((e) => (e as HTMLElement).offsetParent) as HTMLElement[], b = (q: string) => seen(q)[0]?.getBoundingClientRect(), size = (q: string) => seen(q)[0] ? parseFloat(getComputedStyle(seen(q)[0]).fontSize) : 0;
    const dial = b('.htri-dial'), cover = b('.odial-mid') ?? b('.odial-play'), name = b('.htri-title'), kind = b('.htri-sel-text small'), all = b('.htri-all'), acts = b('.htri-acts.under'), hi = b('.htri-hello'), tabs = b('.htri-tabs'), who = seen('.htri-hi')[0], songs = b('.htri-mid li.track');
    return { cover: Math.round(name.top - cover.bottom), acts: acts ? Math.round(name.top - acts.bottom) : null, beside: Math.round(name.left - dial.right), under: songs ? Math.round(songs.top - kind.bottom) : 0, all: all ? Math.round(all.left - name.right) : null, plays: seen('.odial-play-mark').length,
      hello: seen('.htri-hello').length, hi: size('.htri-hi'), title: size('.htri-title'), songs: songs ? Math.round(songs.top - hi.bottom) : null, tabs: Math.round(tabs.top - hi.bottom), cut: who.scrollWidth > who.clientWidth + 1, side: document.documentElement.scrollWidth - innerWidth, stage: Math.round(b('.odial-stage').width) };
  });
  const bad: string[] = [];
  for (const [w, h] of [[2560, 1440], [1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [820, 1180], [390, 844], [360, 740], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700); const a = await read(), wide = w > 760; console.log(w, JSON.stringify(a));
    if (a.under < 0 || (a.all !== null && a.all < 0) || a.hello !== 1 || a.cut || a.side > 1) bad.push(`${w}: ${JSON.stringify(a)}`);
    if (wide && (a.beside < 0 || a.acts === null || a.plays !== 1 || a.hi < a.title * 1.3 || a.hi < 36 || (a.songs ?? 0) < 0 || a.stage < 260)) bad.push(`${w} wide: ${JSON.stringify(a)}`);
    if (!wide && (a.cover < 4 || a.acts === null || a.acts < 0 || a.tabs < 0 || a.hi > a.title || a.hi < 20)) bad.push(`${w} narrow: ${JSON.stringify(a)}`);
  }
  expect(bad.join('\n')).toBe('');
  // a long name on the account has a line of its own rather than leaving the column
  await page.setViewportSize({ width: 1280, height: 720 }); await page.locator('.htri-hi b').last().evaluate((e) => { e.textContent = 'Maximiliana Rose'; }); expect((await read()).cut).toBe(false);
});
