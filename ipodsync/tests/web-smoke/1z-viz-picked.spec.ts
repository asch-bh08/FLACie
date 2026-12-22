import { test, expect, Page } from '@playwright/test';
// @ts-ignore: a plain script, shared with the picture tool
import { beatSound } from './beat-sound.mjs';

// The five visualisers picked on 22 Dec (3t1): each draws, moves with a beat and rests in a quiet passage; and a bar falls as fast on a slow screen as on a quick one.
async function open(page: Page) {
  await page.addInitScript(beatSound);
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/songs');
  await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
  const own = page.locator('.ls-actions').getByRole('button', { name: 'Visualisers', exact: true });
  if (await own.isVisible()) await own.click(); else await page.getByRole('tab', { name: 'Visualisers' }).click();
}
/** The light on the graph (the sum of its alpha), read again and again for [ms]: the least, the most, and how much it changes from one look to the next. */
const light = (page: Page, ms: number) => page.locator('#viz').evaluate((c: HTMLCanvasElement, ms) => new Promise<{ least: number; most: number; moved: number }>((ok) => {
  const s = document.createElement('canvas'); s.width = s.height = 48; const x = s.getContext('2d', { willReadFrequently: true })!, all: number[] = [], end = performance.now() + ms; let last: Uint8ClampedArray | null = null, moved = 0;
  const look = () => {
    x.clearRect(0, 0, 48, 48); x.drawImage(c, 0, 0, 48, 48); const d = x.getImageData(0, 0, 48, 48).data; let n = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) * d[i + 3] / 765; n += v; if (last) moved += Math.abs(d[i + 3] - last[i + 3]); }
    all.push(n); last = d; if (performance.now() < end) setTimeout(look, 40); else ok({ least: Math.min(...all), most: Math.max(...all), moved: moved / all.length });
  }; look();
}), ms);

for (const [w, h] of [[390, 844], [1440, 900]] as const)
  test(`the five picked visualisers move with the beat and rest when it is quiet, at ${w}x${h}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    // the main one is first, and bigger than the others
    const box = (id: string) => page.locator(`.viz-tile[data-viz="${id}"]`).evaluate((t) => { const r = (t as HTMLElement); return { w: r.offsetWidth, h: r.offsetHeight }; });
    await expect(page.locator('.viz-tile').first()).toHaveAttribute('data-viz', 'breathe');
    const main = await box('breathe'), other = await box('ribbons'); expect(main.w).toBeGreaterThan(other.w * 1.9); expect(main.h).toBeGreaterThan(other.h);
    for (const id of ['breathe', 'ribbons', 'halo', 'hills', 'drops']) {
      await page.evaluate(() => { (window as any).__quiet = false; });
      await page.locator(`.viz-tile[data-viz="${id}"]`).click();
      await expect(page.locator(`#viz.${id}`)).toBeVisible();
      await page.waitForTimeout(1800);
      const beat = await light(page, 1500);
      expect(beat.most, `${id} draws`).toBeGreaterThan(200);
      expect(beat.moved, `${id} moves`).toBeGreaterThan(150);
      if (id === 'breathe') expect(beat.most / beat.least, 'the light swells on the beat').toBeGreaterThan(1.12);
      if (id === 'breathe' || id === 'drops') {
        await page.evaluate(() => { (window as any).__quiet = true; }); await page.waitForTimeout(4500);
        const quiet = await light(page, 1200); expect(quiet.moved, `${id} rests`).toBeLessThan(beat.moved * .6);
      }
      await page.getByRole('button', { name: 'All the visualisers' }).click();
    }
    expect(errors).toEqual([]);
  });

// 22 Dec (3t1): the landscape kept its place under the name the shared step uses for its clock, so each drawing made thousands of hills
test('the landscape rolls about six hills a second, however long the page has been open', async ({ page }) => {
  await open(page);
  await page.waitForFunction(() => !!(window as any).flacieViews);
  const made = await page.evaluate(() => {
    const views = (window as any).flacieViews({ freq: () => new Uint8Array(1024).fill(120), nyq: () => 22050, bandOf: () => .5, rgba: () => '#fff', hueSteps: (_: unknown, n: number) => Array(n).fill('#fff'), still: () => false, art: () => '' });
    const g = document.createElement('canvas').getContext('2d'), m: any = {}, c = { pal: ['#fff', '#fff', '#fff'], ground: '#000' };
    for (let i = 0; i < 60; i++) { m.at = 3_600_000 + i * 16.7; views.hills({ g, w: 300, h: 300, dpr: 1, k: 1, m, c, playing: true, ts: m.at }); }
    return m.n;
  });
  expect(made).toBeGreaterThanOrEqual(6); expect(made).toBeLessThanOrEqual(7);
});
