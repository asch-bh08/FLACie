import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';
import { setupDone } from './setup-done';

// 4m6 (26 Dec): Home's random picks stood 55 px apart with covers of 92 px, smaller than their columns, so names wrapped although there was room; and the small line hung at
// (a pick of four small covers counts as one cover: its first small one is half as wide, 1 Jan)
// the foot of its row, a line away from a short name. Covers fill their columns with the same small gap everywhere, and the line is right under its own name.
test('the random picks stand evenly: covers as wide as their column, the line right under the name', async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/'); await setupDone(page);
  await expect(page.locator('.htri-tile:visible').first()).toBeVisible({ timeout: 20_000 });
  const bad: string[] = [];
  for (let deal = 0; deal < 3; deal++) {
    if (deal) { await page.setViewportSize({ width: 1440, height: 900 }); await page.getByRole('button', { name: 'New picks' }).click(); }
    for (const [w, h] of [[2560, 1440], [1920, 1080], [1680, 1050], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [820, 1180], [390, 844], [360, 740]]) {
      await page.setViewportSize({ width: w, height: h }); await page.mouse.move(2, 2); await page.waitForTimeout(900);
      const m = await page.evaluate(() => {
        for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { }
        const tiles = ([...document.querySelectorAll('.htri-tile')] as HTMLElement[]).filter((e) => e.offsetParent), box = (e: Element) => e.getBoundingClientRect(), rows = new Map<number, DOMRect[]>();
        for (const t of tiles) { const r = box(t.querySelector('.lib-mosaic, .cover')!), k = Math.round(r.top); rows.set(k, [...(rows.get(k) ?? []), r]); }
        const between = [...rows.values()].flatMap((r) => r.slice(1).map((x, i) => Math.round(x.left - r[i].right)));
        const under = tiles.map((t) => Math.round(box(t.querySelector('.htri-tile-line')!).top - box(t.querySelector('.htri-tile-title')!).bottom)), g = document.querySelector('.htri-tiles')!;
        const ys = [...rows.keys()].sort((a, b) => a - b), foot = (y: number) => Math.max(...tiles.filter((t) => Math.abs(Math.round(box(t.querySelector('.lib-mosaic, .cover')!).top) - y) < 2).map((t) => box(t).bottom));
        return { all: document.querySelectorAll('.htri-tile').length, n: tiles.length, rows: ys.length, cover: Math.round(rows.get(ys[0])![0].width), between: [Math.min(...between), Math.max(...between)], under: [Math.min(...under), Math.max(...under)], down: ys.slice(1).map((y, i) => Math.round(y - foot(ys[i]))), row: Math.round(Math.max(...ys.map((y) => foot(y) - y))), wide: g.scrollWidth - g.clientWidth };
      });
      console.log(`${deal} ${w}x${h}`, JSON.stringify(m));
      if (m.between[0] < 7 || m.between[1] > 14 || m.between[1] - m.between[0] > 1 || m.under[0] < 0 || m.under[1] > 5 || m.down.some((d) => d < 10 || d >= m.row + 12)   /* (they end level with the block, 4i0: what is left between rows is never room for one more) */ || (w > 760 && m.wide > 1)) bad.push(`deal ${deal} ${w}x${h}: ${JSON.stringify(m)}`);
      if (!deal) await page.locator('.htri-grid').screenshot({ path: `test-results/shots/4m6-${w}.png` });
    }
  }
  expect(bad.join('\n')).toBe('');
});
