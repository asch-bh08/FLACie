import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4h5 (24 Dec): on a wide window the top right of Home greets by the browser's own clock and says how much was heard this week; the picked one's songs start under it,
// and its songs still end level with the picks (4f0-home-even.spec). 4i5 (the same day): it is the biggest line of the page, the name of the picked one stands over its buttons
// under the half circle, and a narrow window has a small greeting over it.
test('the top right of a wide Home greets, the name stands over its buttons, a phone has the small greeting', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 24, 9, 0) });
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/'); await setupDone(page);
  const hello = page.getByTestId('home-hello'); await expect(hello).toBeVisible({ timeout: 20_000 });
  await expect(hello.locator('.hi-m')).toBeVisible(); await expect(hello.locator('.hi-a, .hi-e').filter({ visible: true })).toHaveCount(0);
  await expect(hello).toContainText('tester'); await expect(hello.locator('small')).toHaveText(/this week/);
  const bad: string[] = [];   // (the pick is drawn by lot: one of only two songs shows both, any other at least three)
  for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(500);
    const r = await page.evaluate(() => { const b = (s: string) => document.querySelector(s)!.getBoundingClientRect(), a = b('.htri-hello'), t = b('.htri-list-head, .htri-mid li.track'), n = b('.htri-name'), h2 = document.querySelector('.htri-name h2') as HTMLElement, acts = b('.htri-dial > .htri-acts'), arc = b('.htri-spin'), g = b('.htri-grid-head'), m = document.querySelector('.htri-hello') as HTMLElement;
      return { over: acts.top - n.bottom, clear: n.top - arc.bottom, whole: h2.scrollWidth <= h2.clientWidth && n.left >= arc.left - 1 && n.right <= arc.right + 1, size: parseFloat(getComputedStyle(document.querySelector('.htri-hello .htri-hi:not(.small *)')!).fontSize) - parseFloat(getComputedStyle(h2).fontSize), under: t.top - a.bottom, level: a.top - g.top, right: a.left > innerWidth / 2, cut: m.scrollWidth > m.clientWidth, songs: [...document.querySelectorAll('.htri-mid li.track')].filter((e) => (e as HTMLElement).offsetParent).length, has: document.querySelectorAll('.htri-sel > ol.tracks > li').length }; });
    if (r.under < 0 || r.over < 0 || r.clear < -12 || !r.whole || r.size <= 0 || Math.abs(r.level) > 12 || !r.right || r.cut || r.songs < Math.min(3, r.has)) bad.push(`${w}: ${JSON.stringify(r)}`);
  }
  expect(bad.join('\n')).toBe('');
  // something above the songs grows and nothing else changes (a late font, a longer line): the songs are cut again for the room that is left
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(500);
  await hello.evaluate((e) => { (e as HTMLElement).style.minHeight = e.clientHeight + 30 + 'px'; });
  await expect.poll(() => page.evaluate(() => { const m = document.querySelector('.htri-mid')!; return m.scrollHeight - m.clientHeight; }), 'the songs stay inside their column').toBeLessThanOrEqual(2);
  await page.clock.setSystemTime(new Date(2026, 11, 24, 20, 0)); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await expect(hello.locator('.hi-e')).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 }); await expect(hello).toBeVisible();
  const small = page.getByTestId('home-hello-small'); await expect(small).toBeHidden();
  for (const [w, h] of [[390, 844], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h }); await expect(hello).toBeHidden(); await expect(small.locator('.hi-e')).toBeVisible(); await expect(small).toContainText('tester'); await expect(page.locator('.htri-name')).toBeHidden();
    const s = await small.evaluate((e) => ({ high: e.getBoundingClientRect().height, side: document.documentElement.scrollWidth - innerWidth, over: document.querySelector('.htri-tabs')!.getBoundingClientRect().top - e.getBoundingClientRect().bottom }));
    expect(s.high, `${w}: small`).toBeLessThan(64); expect(s.side).toBeLessThanOrEqual(0); expect(s.over, `${w}: clear of the tabs`).toBeGreaterThanOrEqual(0);
  }
});
