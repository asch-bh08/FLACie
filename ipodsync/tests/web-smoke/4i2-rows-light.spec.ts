import { test, expect } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 4i2: what makes a long list light to scroll, kept: in Songs each song keeps its own row while the list moves (every row on the screen used to be written
// over with the next song at every step), and in a long list only the rows about to come in are being moved (all of those further down were a layer each).
for (const [w, h] of [[1440, 900], [390, 844]] as const) test(`Songs: a song keeps its row while the list moves, with its focus (${w}x${h})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/songs');
  const rows = page.locator('.tracks.virtual > .track'); await expect(rows.nth(13)).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(1500);
  // (the first 20 songs are in the page itself and always stay; the rows that come and go begin after them, so the list is moved there first, 25 Dec)
  const FIRST = 20; await rows.nth(FIRST - 1).evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 160));
  await expect(rows.nth(FIRST + 16)).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(1500);
  const at = await rows.nth(FIRST + 15).evaluate((el) => { (window as any).__row = el; (window as any).__imgs = 0; el.querySelector<HTMLElement>('.track-main')!.focus({ preventScroll: true });
    new MutationObserver((l) => { (window as any).__imgs += l.length; }).observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'data-song', 'aria-label'] });
    return { song: el.getAttribute('data-song'), first: document.querySelectorAll('.tracks.virtual > .track')[20].getAttribute('data-song') }; });
  // far enough that the first of those rows are let go, not so far that this one is
  await rows.nth(FIRST + 15).evaluate((el) => scrollBy(0, el.getBoundingClientRect().top - 160));
  await expect.poll(() => rows.nth(FIRST).getAttribute('data-song')).not.toBe(at.first);
  const now = await page.evaluate(() => { const el = (window as any).__row as HTMLElement; return { there: el.isConnected, song: el.getAttribute('data-song'), written: (window as any).__imgs, focused: el.contains(document.activeElement) }; });
  expect(now).toEqual({ there: true, song: at.song, written: 0, focused: true });
  // and every song is there once, in one run without a gap (its place in the page: a row just coming in is still tipping up)
  const all = await rows.evaluateAll((l) => l.map((e) => ({ s: e.getAttribute('data-song'), t: (e as HTMLElement).offsetTop, b: (e as HTMLElement).offsetTop + (e as HTMLElement).offsetHeight })));
  expect(new Set(all.map((x) => x.s)).size).toBe(all.length);
  // (between the page's own rows and those in sight is the room of the ones let go)
  for (let i = 1; i < all.length; i++) if (i !== FIRST) expect(Math.abs(all[i].t - all[i - 1].b), `row ${i}`).toBeLessThanOrEqual(12);
});

test('Songs: Tab walks down the list past the rows first drawn', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await page.goto('/songs');
  const rows = page.locator('.tracks.virtual > .track'); await expect(rows.nth(13)).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(1500);
  await rows.first().locator('.track-main').focus(); const seen: string[] = [];
  for (let i = 0; i < 90; i++) { const s = await page.evaluate(() => document.activeElement?.closest('.track')?.getAttribute('data-song') ?? null); if (s && seen.at(-1) !== s) seen.push(s); await page.keyboard.press('Tab'); await page.waitForTimeout(30); }
  expect(seen.length).toBeGreaterThan(25); expect(new Set(seen).size).toBe(seen.length);
});
