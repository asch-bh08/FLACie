import { test, expect, Page } from '@playwright/test';
import { signIn } from './press-everything';

// 4u1 (28 Dec): play, pause, next and previous went to the server and back before anything happened: the music went on for as long as that took. On a line of 500 ms each
// way the press now acts in the page itself, and what the server says after it changes nothing back.
type Line = { lag: number; lost: boolean };
const KEY = (k: string) => `.player [data-key=${k}]`;
async function start(page: Page): Promise<Line> {
  const line: Line = { lag: 0, lost: false };
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) { if (!this.muted && /stream/.test(this.src)) (window as any).__song = this; return play.call(this); }; });
  await page.routeWebSocket(/_blazor/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (line.lost) return; if (line.lag) setTimeout(() => server.send(m), line.lag); else server.send(m); });
    server.onMessage((m) => { if (line.lag) setTimeout(() => ws.send(m), line.lag); else ws.send(m); });
  });
  await signIn(page);
  await page.goto('/artist/Hires%20Lab'); await page.waitForTimeout(800);
  await page.getByRole('link', { name: /Lab Album/ }).first().click();
  await page.locator('.tracks .track-main').first().click();
  await expect(page.locator(KEY('play'))).toHaveAttribute('aria-label', 'Pause');
  await expect.poll(() => page.evaluate(() => (window as any).__song?.currentTime ?? 0)).toBeGreaterThan(0.2);
  await page.waitForTimeout(700); line.lag = 500;
  return line;
}
/** Presses each key in turn, [ms] apart, and writes down every state of the player and of its button from the first press on. */
const press = (page: Page, keys: string[], apart = 60, ms = 2200) => page.evaluate(async ([keys, apart, ms]) => {
  const a = () => (window as any).__song as HTMLAudioElement, t0 = performance.now(), from = a().src, seen: string[] = []; let n = 0, quiet = -1; a().currentTime = 0;   // (the song is three seconds long)
 
  while (performance.now() - t0 < (ms as number)) {
    if (n < keys.length && performance.now() - t0 >= n * (apart as number)) { (document.querySelector(`.player [data-key=${keys[n]}]`) as HTMLElement).click(); n++; }
    await new Promise(requestAnimationFrame);
    const b = document.querySelector('.player [data-key=play]') as HTMLElement, icon = b.dataset.now ?? b.getAttribute('aria-label')!.toLowerCase();
    if (quiet < 0 && a().paused) quiet = Math.round(performance.now() - t0);
    const s = `${icon} ${a().paused ? 'quiet' : 'sounds'}${a().src === from ? '' : ' new'}`; if (n === keys.length && seen.at(-1) !== s) seen.push(s);
  }
  const b = document.querySelector('.player [data-key=play]') as HTMLElement;
  return { quiet, seen, now: b.dataset.now ?? null, label: b.getAttribute('aria-label'), at: a().currentTime, left: b.querySelectorAll('.now').length };
}, [keys, apart, ms] as [string[], number, number]);

test('pause and play act in the next frame and the server\'s answer changes nothing back', async ({ page }) => {
  await start(page);
  const off = await press(page, ['play']); console.log(JSON.stringify(off));
  expect(off.quiet).toBeGreaterThanOrEqual(0); expect(off.quiet).toBeLessThan(120);
  expect(off.seen).toEqual(['play quiet']); expect(off).toMatchObject({ now: null, label: 'Play', left: 0 });
  const on = await press(page, ['play'], 60, 1300); console.log(JSON.stringify(on));
  expect(on.seen).toEqual(['pause sounds']); expect(on).toMatchObject({ now: null, label: 'Pause' });
  const twice = await press(page, ['play', 'play', 'play'], 90); console.log(JSON.stringify(twice));
  expect(twice.seen.at(-1)).toBe('play quiet'); expect(twice).toMatchObject({ now: null, label: 'Play' });
});

test('next is quiet at once and the next song plays; pause pressed meanwhile is kept for it', async ({ page }) => {
  await start(page);
  const next = await press(page, ['next'], 60, 2600); console.log(JSON.stringify(next));
  expect(next.quiet).toBeLessThan(120); expect(next.seen.at(-1)).toBe('pause sounds new');
  expect(next.seen.some((s) => s.startsWith('play ')), 'the button never says paused in between').toBe(false);
  const held = await press(page, ['next', 'play'], 120, 5000); console.log(JSON.stringify(held));
  expect(held.seen.every((s) => s.startsWith('play quiet')), 'paused, and it stays so').toBe(true); expect(held.seen.at(-1)).toBe('play quiet new'); expect(held.label).toBe('Play');
});

test('next on a line that is gone: the song goes on by itself', async ({ page }) => {
  const line = await start(page); line.lost = true;
  const r = await press(page, ['next'], 60, 3600); line.lost = false; console.log(JSON.stringify(r));
  expect(r.quiet).toBeLessThan(120); expect(r.seen.at(-1)).toBe('pause sounds');
});
