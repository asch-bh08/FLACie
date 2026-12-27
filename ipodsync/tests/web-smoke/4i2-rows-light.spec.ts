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
  // every row that comes and goes is remembered with its song, and the last one has the focus
  const first = await page.evaluate((n) => { const w = window as any, l = [...document.querySelectorAll<HTMLElement>('.tracks.virtual > .track')].slice(n);
    w.__held = new Map(l.map((el) => [el.dataset.song, el])); w.__written = new Set(); const last = l[l.length - 1]; w.__last = last.dataset.song;
    last.querySelector<HTMLElement>('.track-main')!.focus({ preventScroll: true });
    for (const el of l) new MutationObserver(() => w.__written.add(el)).observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['src', 'data-song', 'aria-label'] });
    return l[0].dataset.song; }, FIRST);
  // on in small steps until the first of them is let go: how many go at once is the browser's and the window's own business
  await expect.poll(async () => { await page.evaluate(() => scrollBy(0, 124)); await page.waitForTimeout(150); return rows.nth(FIRST).getAttribute('data-song'); }, { timeout: 20_000, intervals: [50] }).not.toBe(first);
  await page.waitForTimeout(300);
  const now = await page.evaluate((n) => { const w = window as any, l = [...document.querySelectorAll<HTMLElement>('.tracks.virtual > .track')].slice(n), both = l.filter((el) => w.__held.has(el.dataset.song));
    return { both: both.length, another: both.filter((el) => w.__held.get(el.dataset.song) !== el).length, written: both.filter((el) => w.__written.has(el)).length, focus: document.activeElement?.closest<HTMLElement>('.track')?.dataset.song === w.__last }; }, FIRST);
  expect(now.both).toBeGreaterThan(3); expect(now).toMatchObject({ another: 0, written: 0, focus: true });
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

// 3y8, 26 Dec: the list measured its rows while they were still tipping in, so with 14,000 songs it thought it was 300 rows further on in the middle of a scroll,
// swapped every row and swapped them back; and it drew its first rows only in the first step of a scroll. Also what one row put in costs: its neighbours stay as they are.
for (const [w, h] of [[1440, 900], [390, 844]] as const) test(`Songs: the list has its rows before the scroll and never jumps in it (${w}x${h})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await signIn(page); await page.goto('/songs');
  const rows = page.locator('.tracks.virtual > .track'); await expect.poll(() => rows.count(), { timeout: 20_000 }).toBeGreaterThan(30); await page.waitForTimeout(1200);
  expect(await rows.count(), 'a screen or two of rows, not a hundred').toBeLessThan(70);
  await page.evaluate(() => { const w = window as any, t = document.querySelector('.tracks.virtual')!; w.__off = [];
    const look = () => { const room = [...t.children].find((e) => !e.classList.contains('track')) as HTMLElement, next = room.nextElementSibling as HTMLElement; if (next?.classList.contains('track')) { const at = next.offsetTop; if (at > scrollY + innerHeight + 700) w.__off.push([Math.round(scrollY), at]); } };
    new MutationObserver(look).observe(t, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] }); });
  await page.mouse.move(w / 2, h / 2);
  for (const dy of [160, -160]) for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(40); }
  expect(await page.evaluate(() => (window as any).__off), 'rows drawn far below the screen in the middle of a scroll').toEqual([]);
});

// 27 Dec: the colour of selected text stood on :root, and the browser worked out the style of every element again each time a page change began (0.1 s on a PC,
// more on a phone). On the body it costs nothing. Selected text keeps its colour everywhere.
test('a page change does not work out the whole page anew: selected text has its colour from the body, not the root', async ({ page }) => {
  await signIn(page);
  await expect(page.locator('main.content h1, main.content b').first()).toBeAttached();
  const colours = await page.evaluate(() => [document.documentElement, document.body, document.querySelector('main.content h1, main.content b')!].map((e) => getComputedStyle(e, '::selection').backgroundColor));
  expect(colours[0]).toBe('rgba(0, 0, 0, 0)');
  expect(colours[1]).not.toBe('rgba(0, 0, 0, 0)'); expect(colours[2]).toBe(colours[1]);
});
