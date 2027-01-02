import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4d4, 4j8, 3h3a: Now Playing opens and goes from page to page at once, and a page that stands still costs next to nothing while the song plays.
const COVER = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#d8402c"/></svg>';
/** Milliseconds from the press to the first frame in which `sel` is really in sight, taken inside the page. */
const press = (page: Page, button: string, sel: string) => page.evaluate(async ({ button, sel }) => {
  const seen = (s: string) => [...document.querySelectorAll<HTMLElement>(s)].find((e) => e.checkVisibility({ visibilityProperty: true }) && e.getClientRects().length);
  const b = seen(button); if (!b) throw new Error('no button ' + button);
  const t = performance.now(); b.click();
  while (!seen(sel)) { if (performance.now() - t > 5000) return 5000; await new Promise(requestAnimationFrame); }
  await new Promise(requestAnimationFrame); return Math.round(performance.now() - t);
}, { button, sel });
const middle = (l: number[]) => [...l].sort((a, b) => a - b)[l.length >> 1];

for (const [name, w, h] of [['phone', 390, 844], ['computer', 1366, 768]] as const) test(`${name}: Now Playing and its pages open at once, and stand still for free`, async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.setItem('flacie.playerTips', '3'); } catch { } });
  await page.route(/\/art\//, (r) => r.fulfill({ contentType: 'image/svg+xml', body: COVER }));
  await signIn(page); await page.goto('/songs');
  await page.locator('.track-main').first().click(); await expect(page.locator('.player .bar-text')).toBeVisible();
  await page.waitForTimeout(1500);
  const open = await press(page, '.player .bar-text', '.np .ls-names h2');
  await page.waitForTimeout(1500);
  const took: Record<string, number[]> = { Lyrics: [], Visualisers: [] };
  for (let i = 0; i < 5; i++) for (const p of ['Lyrics', 'Visualisers']) {
    took[p].push(await press(page, `.np button[aria-label="${p}"]`, `.np .ls-side[aria-label="${p}"]`));
    await page.waitForTimeout(500);
    if (name === 'phone') { await page.locator('.np .ls-side-cover').click(); await page.waitForTimeout(500); }
  }
  // the page that stands still: what the main thread does in five seconds of music
  if (name === 'computer') await page.locator('.np').getByRole('tab', { name: 'Up next', exact: true }).first().click();
  await page.waitForTimeout(1500);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable');
  const busy = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration')!.value;
  // (by the frame, not by the share of the time: a lighter page draws more of them, and looked dearer for it, 27 Dec)
  await page.evaluate(() => { const w = window as any; w.__frames = 0; const f = () => { w.__frames++; requestAnimationFrame(f); }; f(); });
  const a = await busy(); await page.waitForTimeout(5000); const spent = (await busy()) - a, frames = await page.evaluate(() => (window as any).__frames as number), each = spent * 1000 / frames;
  console.log(`${name}: open ${open} ms; Lyrics ${took.Lyrics.join(', ')} ms; Visualisers ${took.Visualisers.join(', ')} ms; standing still ${each.toFixed(1)} ms a frame, ${(frames / 5).toFixed(0)} frames a second`);
  expect(open).toBeLessThan(800);
  for (const p of Object.keys(took)) expect(middle(took[p]), p).toBeLessThan(400);
  expect(each).toBeLessThan(14);
  // the page behind it is not drawn while it is covered, and there again at once as the player closes
  await expect(page.locator('main.content')).toHaveCSS('content-visibility', 'hidden');
  await page.keyboard.press('Escape'); await expect(page.locator('main.content')).toHaveCSS('content-visibility', 'visible', { timeout: 1000 });
});
