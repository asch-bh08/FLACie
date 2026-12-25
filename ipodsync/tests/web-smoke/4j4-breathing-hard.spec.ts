import { test, expect, Page } from '@playwright/test';
import fs from 'node:fs';
// @ts-ignore: a plain script, shared with the picture tool
import { beatSound } from './beat-sound.mjs';

// The breathing cover's hard cases (4j4, 25 Dec): paused, less motion asked for, a cover that cannot be read, other sizes, and what it costs.
const swell = (page: Page, ms: number) => page.locator('.ls-cover').evaluate((c, ms) => new Promise<number>((ok) => {
  let most = 0; const end = performance.now() + ms;
  const look = () => { most = Math.max(most, parseFloat(getComputedStyle(c).scale) || 1); if (performance.now() < end) requestAnimationFrame(look); else ok(most); }; look();
}), ms);
async function player(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h }); await page.addInitScript(beatSound);
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.goto('/songs'); await page.locator('.track').first().locator('button.track-main').click();
  await page.getByRole('button', { name: 'Open Now Playing' }).click();
  for (let i = 0; i < 3; i++) { const rep = page.locator('.ls-transport button[aria-label^="Repeat"]'); if ((await rep.getAttribute('aria-label')) === 'Repeat one') break; await rep.click(); await page.waitForTimeout(300); }
  await expect(page.locator('.ls-cover')).toBeVisible();
}

test('it rests while paused and goes on with the music', async ({ page }) => {
  await player(page, 390, 844);
  expect(await swell(page, 4500)).toBeGreaterThan(1.006);
  await page.locator('.ls-transport').getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.locator('.ls-transport').getByRole('button', { name: 'Play', exact: true })).toBeVisible(); await page.waitForTimeout(700);
  expect(await swell(page, 2500), 'paused').toBeLessThan(1.001);
  await page.locator('.ls-transport').getByRole('button', { name: 'Play', exact: true }).click();
  expect(await swell(page, 4500), 'playing again').toBeGreaterThan(1.006);
});

test('it rests for someone who asks for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await player(page, 390, 844);
  expect(await swell(page, 4500)).toBeLessThan(1.001);
});

test('a cover that cannot be read breaks nothing', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/\/(art|cover)[/?]|\/Images\//i, (r) => r.abort());
  await player(page, 390, 844); await swell(page, 2500);
  await expect(page.locator('.ls-transport')).toBeVisible(); expect(errors).toEqual([]);
});

for (const [w, h] of [[844, 390], [820, 1180], [1920, 1080]] as const)
  test(`it breathes inside the screen (${w}x${h})`, async ({ page }) => {
    await player(page, w, h); await page.waitForTimeout(1000);
    const b = (await page.locator('.ls-cover').boundingBox())!, most = await swell(page, 4500); expect(most).toBeGreaterThan(1.006);
    const more = b.width * (most - 1) / 2; expect(b.x - more).toBeGreaterThanOrEqual(0); expect(b.x + b.width + more).toBeLessThanOrEqual(w); expect(b.y - more).toBeGreaterThanOrEqual(0); expect(b.y + b.height + more).toBeLessThanOrEqual(h);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

test('it lays nothing out again and costs little', async ({ page }) => {
  await player(page, 1440, 900); await page.waitForTimeout(2500);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const cost = async (on: boolean) => {
    await page.evaluate((on) => (window as any).flacie.coverBreathes(on), on); await page.waitForTimeout(700);
    const read = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const a = await read(); await page.waitForTimeout(5000); const b = await read();
    return { task: (b.TaskDuration - a.TaskDuration) / 5, layout: (b.LayoutDuration - a.LayoutDuration) / 5 };
  };
  const off = await cost(false), on = await cost(true);
  await test.info().attach('cost', { body: JSON.stringify({ off, on }) }); fs.mkdirSync('test-results/shots', { recursive: true }); fs.writeFileSync('test-results/shots/4j4-cost.json', JSON.stringify({ off, on }));
  expect(on.layout - off.layout).toBeLessThan(.02);
});

for (const [w, h] of [[390, 844], [1440, 900]]) test(`no cover behind the graphs, blurred neither (${w}x${h})`, async ({ page }) => {
  await player(page, w, h);
  const washes = () => page.locator('.ls-wash').evaluateAll((e) => e.filter((x) => (x as HTMLElement).checkVisibility({ opacityProperty: true })).length);
  await page.locator('.ls').getByRole('tab', { name: 'Lyrics' }).or(page.locator('.ls').getByRole('button', { name: 'Lyrics', exact: true })).first().click(); await expect(page.locator('html.lyrics-tab, .ls.lyrics-tab').first()).toBeAttached();
  if (w > 1100) await expect.poll(washes, { message: 'Lyrics keeps it' }).toBeGreaterThan(0);
  // on a phone the open page lies over the cover and has the four buttons of its own
  await (w > 1100 ? page.locator('.ls').getByRole('tab', { name: 'Visualisers' }) : page.locator('.ls-side .ls-actions').getByRole('button', { name: 'Visualisers', exact: true })).click(); await expect(page.locator('.ls.viz-tab')).toBeAttached();
  await expect.poll(washes).toBe(0);
});
