import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4i0 (24 Dec): on a wide Home the last words of every column end on one line (the random picks, the icons under the half circle, who sings the last song).
// Play is the sign on the big cover at every width, and nowhere else (4m3, 27 Dec; until then a wide Home had it as a button in the row).
const ends = (page: Page) => page.evaluate(() => {
  const seen = (q: string) => [...document.querySelectorAll('.home-tri ' + q)].filter((e) => (e as HTMLElement).offsetParent) as HTMLElement[];
  for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { }
  const foot = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().bottom; }, last = (l: HTMLElement[]) => l.length ? Math.max(...l.map(foot)) : null;
  const lines = seen('.htri-tile-line'), rows = seen('.htri-mid li.track'), row = rows.at(-1), sub = row ? [...row.querySelectorAll('.track-title, .track-sub, .dl-tag')].filter((e) => (e as HTMLElement).offsetParent).at(-1) : null, mid = document.querySelector('.htri-mid')!;
  const shelf = document.querySelector('.home-hero ~ .shelf .shelf-head')?.getBoundingClientRect().top ?? 1e6;
  return { picks: innerWidth >= 1280 ? last(lines) : null, buttons: (() => { const l = seen('.htri-acts.under .ocap-act'); return l.length ? Math.max(...l.map((e) => { const r = e.getBoundingClientRect(), i = parseFloat(getComputedStyle(e.querySelector('svg')!).width) || 24; return r.bottom - (r.height - i) / 2; })) : null; })() /* (the icon's foot: 24 px, 28 on a large window (5b4), in the middle of its button) */, song: sub ? foot(sub) : null,
    rows: rows.length, high: rows.map((r) => Math.round(r.getBoundingClientRect().height)), over: row && innerWidth >= 1280 ? row.getBoundingClientRect().bottom - shelf : -1, spill: mid.scrollHeight - mid.clientHeight, mark: seen('.odial-play-mark').length };
});
/** The middle shows a pick with three songs or more: what is dealt first may have one or none, then the random picks are pressed one by one until one has them. */
const withSongs = async (page: Page) => {
  const third = page.locator('.htri-sel > ol.tracks > *').nth(2), tiles = page.locator('.htri-tile:visible');
  for (let i = 0; i < 8; i++) {
    if (await third.waitFor({ timeout: i ? 3000 : 8000 }).then(() => true, () => false)) return;
    await tiles.nth(i % Math.max(1, await tiles.count())).click({ timeout: 5000 }).catch(() => { });
  }
  await third.waitFor({ timeout: 5000 });
};
test('4i0: the three columns of a wide Home end on one line, and Play is there once', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/'); await setupDone(page);
  await expect(page.locator('.htri-acts.under .htri-shuf')).toBeVisible({ timeout: 20_000 });
  await page.mouse.move(2, 2);   // (a tile under the resting mouse leans, and its words were measured leaning)
  const bad: string[] = [];
  for (let deal = 0; deal < 3; deal++) {
    if (deal) { await page.setViewportSize({ width: 1440, height: 900 }); await page.locator('.htri-grid-head button').click(); await page.mouse.move(2, 2); }
    for (const [w, h] of [[2560, 1440], [1920, 1080], [1680, 1050], [1440, 900], [1366, 768], [1280, 800], [1280, 720], [1024, 768], [820, 1180]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(150);
      let a = await ends(page); for (let i = 0; i < 12; i++) { await page.waitForTimeout(250); const b = await ends(page), same = JSON.stringify(a) === JSON.stringify(b); a = b; if (same) break; }
      const all = [a.picks, a.buttons, a.song].filter((x): x is number => x !== null);
      if (all.length < (w >= 1280 ? 3 : 2) || Math.max(...all) - Math.min(...all) > 3 || Math.min(...a.high) < 52 || a.spill > 2 || a.over > 0 || a.mark !== 1) bad.push(`deal ${deal} ${w}x${h}: ${JSON.stringify(a)}`);
    }
  }
  expect(bad.join('\n')).toBe('');
  // a pick of four songs with nothing beside them (its rows are the highest there are) stays clear of the heading under it; it depended on what was dealt (25 Dec)
  for (const [w, h] of [[1280, 800], [1440, 900], [1280, 720]]) {
    // (loaded anew for each size: after the list was cut by hand once, the page could not draw it again)
    await page.setViewportSize({ width: w, height: h }); await page.goto('/'); await page.locator('.htri-dial').waitFor(); await withSongs(page);
    // (cut again until it stays: a page that only now goes live draws its rows anew)
    for (let i = 0; i < 6; i++) { await page.evaluate(() => { document.querySelector('.htri-mid .htri-rest')?.remove(); const l = document.querySelector('.htri-sel > ol.tracks')!; while (l.children.length > 4) l.lastElementChild!.remove(); });
      await page.waitForTimeout(900); if (await page.locator('.htri-mid li.track').count() <= 4) break; }
    const a = await ends(page); expect(a.rows, `${w}x${h}`).toBeGreaterThanOrEqual(3); expect(a.rows, `${w}x${h}`).toBeLessThanOrEqual(4);   // (what was dealt may be three)
    expect(a.over, `${w}x${h}: ${JSON.stringify(a)}`).toBeLessThanOrEqual(0);
  }
  await page.goto('/'); await expect(page.locator('.htri-acts.under .htri-shuf')).toBeVisible({ timeout: 20_000 });   // (the list was cut by hand)
  await page.setViewportSize({ width: 1440, height: 900 }); await withSongs(page); await page.mouse.move(2, 2);   // (a pick without songs has its Play off)
  await page.locator('.htri-dial .odial-play').click(); await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator('.np')).toBeVisible(); await page.waitForTimeout(1000); await page.keyboard.press('Escape'); await expect(page.locator('.np')).toHaveCount(0, { timeout: 15_000 });   // (Play opens the player over the page)
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('.odial-play-mark')).toBeVisible();
});
