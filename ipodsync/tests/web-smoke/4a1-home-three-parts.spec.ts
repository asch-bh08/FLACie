import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4a1 (22 Dec): Home's top on a wide window: the random picks on the left, the half circle in the middle, the pick's title, buttons and songs on the
// right, all ending on one line (3z8), low enough that Home's rows show under it; narrower: the half circle and the songs side by side, the picks under.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  let m = Date.now();   // newest first in the half circle: the order as written here, not by which millisecond each was made in
  const pl = (id: string, n: string, from: number, k: number) => ({ id, n, m: m -= 1000, jf: null, tracks: Array.from({ length: k }, (_, i) => song(from + i)) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [pl('tw1', 'Late Night Drive', 0, 30), pl('tw2', 'Gym Mix', 12, 26), pl('tw3', 'Sunday', 4, 25), pl('tw4', 'Throwbacks', 2, 27), pl('tw5', 'Nothing Yet', 0, 0)], adminGuided: true, welcomed: true };
  const r = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  expect(r.ok).toBeTruthy();
}
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
const look = async (page: Page) => { await expect(page.locator('.htri-sel > ol.tracks li.track:visible').first(), 'its songs are drawn').toBeVisible(); return measure(page); };
const measure = (page: Page) => page.evaluate(() => {
  const q = (s: string) => document.querySelector(s) as HTMLElement, box = (e: Element) => e.getBoundingClientRect(), seen = (e: Element) => (e as HTMLElement).offsetParent !== null;
  const ol = q('.htri-sel > ol.tracks'), rows = ([...ol.querySelectorAll('li.track')] as HTMLElement[]).filter(seen), acts = [...document.querySelectorAll('.htri-acts > *')].filter(seen);
  // (their places without the motion they come in with)
  const tiles = ([...document.querySelectorAll('.htri-tile')] as HTMLElement[]).filter(seen), g0 = q('.htri-tiles'), up = tiles[0].offsetParent === g0 ? 0 : g0.offsetTop;
  const x = (s: string) => Math.round(box(q(s)).left), end = (e: HTMLElement) => e.offsetTop + e.offsetHeight;
  const bar = document.querySelector('.player') ? box(q('.player')).top : innerHeight, shelf = document.querySelector('.home-hero ~ .shelf');
  return { songs: Math.round(box(ol).top + end(rows.at(-1)!) - (rows[0].offsetParent === ol ? 0 : ol.offsetTop)), tiles: Math.round(box(g0).top + Math.max(...tiles.map((t) => end(t) - up))), tri: Math.round(box(q('.home-tri')).bottom),
    rows: rows.length, spread: Math.max(...rows.map((r) => r.offsetHeight)) - Math.min(...rows.map((r) => r.offsetHeight)), high: rows[0].offsetHeight, actRows: new Set(acts.map((a) => Math.round(box(a).bottom))).size, under: innerWidth <= 760 || acts.every((a) => box(a).top >= box(q('.htri-dial .odial-stage')).bottom - 2 && a.closest('.htri-dial')), uneven: innerWidth <= 760 ? 0 : (() => { const t = acts.filter((x) => !x.classList.contains('primary')).map((x) => box(x.querySelector('svg')!).top); return Math.max(...t) - Math.min(...t); })(), actsOver: acts.some((a) => a.scrollWidth > a.clientWidth + 1),
    boxes: [...document.querySelectorAll('.home-tri, .home-tri *')].filter((e) => !(innerWidth <= 760 && e.className === 'htri-tiles') && /auto|scroll/.test(getComputedStyle(e).overflowY) && seen(e)).map((e) => e.className),
    n: tiles.length, cols: new Set(tiles.map((t) => t.offsetLeft)).size, cards: x('.htri-grid'), dial: x('.htri-dial'), mid: x('.htri-mid'), below: shelf ? Math.round(bar - box(shelf).top) : -1, page: document.documentElement.scrollWidth <= innerWidth + 1 };
});

test('4a1: cards, half circle and songs side by side, level, no scroll boxes, rows of Home showing under them', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/playlist/tw1'); await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first().evaluate((b) => (b as HTMLElement).click()).catch(() => { });
  await page.waitForTimeout(2500);   // (the place in the queue is kept a moment later)
  await page.goto('/'); await setupDone(page);
  await expect(page.locator('.player')).toBeVisible({ timeout: 20_000 });
  await page.locator('.htri-dial .odial-item').nth(1).click();
  await expect(page.locator('.htri-acts > :visible')).toHaveCount(5, { timeout: 10_000 });   // Shuffle, Play next, Spin, See all, Playing now (Play is on the cover, 4m3)
  await page.mouse.move(5, 400); const bad: string[] = [];
  for (const [w, h] of [[2560, 1300], [1920, 950], [1500, 900], [1440, 900], [1366, 768], [1280, 720], [1100, 800], [1024, 768], [768, 1024]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(900);
    const a = await look(page); console.log(`${w}x${h}`, JSON.stringify(a));
    // a cover that isn't there has its note in the middle
    const off = await page.locator('.htri-tile .cover, .odial-item .cover, .odial-mid .cover').evaluateAll((l) => l.map((c) => { const n = c.querySelector('.cover-ph svg'); if (!n) return 0; const a = c.getBoundingClientRect(), b = n.getBoundingClientRect(); return Math.abs(a.top + a.height / 2 - b.top - b.height / 2); }));
    if (Math.max(...off) >= 3) console.log(`${w}: ${await page.locator('.htri-tile .cover, .odial-item .cover, .odial-mid .cover').nth(off.indexOf(Math.max(...off))).evaluate((c) => c.parentElement!.parentElement!.className + ' > ' + c.parentElement!.className + ' > ' + c.outerHTML.slice(0, 400))}`);
    expect(Math.max(...off)).toBeLessThan(3);
    await page.screenshot({ path: `test-results/shots/4a1-${w}.png` });
    // (4p0, 27 Dec: under 1280 too the half circle stands in the middle, so the cards under it begin further left)
    if (w >= 1280 ? !(a.cards < a.dial && a.dial < a.mid) : !(a.dial < a.mid && a.cards <= a.dial)) bad.push(`${w}: order ${a.cards} ${a.dial} ${a.mid}`);
    if (w >= 1280 && (Math.abs(a.songs - a.tri) > 20 || /* (4i0: the last song's words are on the line, the foot of its row hangs under it; 4i0-home-one-line reads the words) */ Math.abs(a.tiles - a.tri) > 8)) bad.push(`${w}: not level: songs ${a.songs} cards ${a.tiles} block ${a.tri}`);
    if (w >= 1280 && a.below < 60) bad.push(`${w}: ${a.below} px of the rows below show`);
    if (a.spread > 1 || a.high < 53 || a.high > 78 || /* (4i0: up to 78 so that three songs end on the line; with 70 it was red whenever the picks were dealt that way, 25 Dec) */ a.rows < 3) bad.push(`${w}: ${a.rows} rows of ${a.high}, ${a.spread} uneven`);
    if (a.actRows !== 1 || a.actsOver || !a.under || a.uneven > 1) bad.push(`${w}: buttons`);
    if (a.boxes.length || !a.page) bad.push(`${w}: scroll boxes ${a.boxes}`);
    if (a.n % a.cols) bad.push(`${w}: ${a.n} cards in ${a.cols} columns`);
  }
  expect(bad.join('\n')).toBe('');
  // Show all opens every song in the page, Show less closes it, another pick starts short again
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(500);
  const all = page.locator('.htri-all'), rows = page.locator('.htri-sel li.track:visible'), few = await rows.count(); let total = Number((await page.locator('.htri-list-head').innerText()).replace(/\D+/g, ''));
  expect(total).toBeGreaterThan(20);
  // 4v9 (28 Dec): only the first songs are sent until Show all asks for the rest
  expect(await page.locator('.htri-sel li.track').count()).toBe(Math.min(24, total));
  await all.click(); await expect(rows).toHaveCount(total); await expect(all).toHaveText('Show less');
  await all.click(); await expect(rows).toHaveCount(few);
  await all.click(); await page.locator('.htri-tile:visible').first().click(); await expect(all).not.toHaveText('Show less');
  // a playlist without songs: nothing to play, and Play and Shuffle say so (they opened the player on the song before, and left shuffle on)
  const empty = page.locator('.htri-dial .odial-item[aria-label*="Nothing Yet"], .htri-dial .odial-item[title*="Nothing Yet"]').first();
  // (turned to, as a person would: playlists that tests before this one made stand in the half circle too, and it was round the back, 24 Dec)
  for (let i = 0; i < 20 && !(await empty.isVisible()); i++) { await page.locator('.htri-dial [data-odial]').press('ArrowRight'); await page.waitForTimeout(400); }
  await empty.click(); await expect(page.locator('.htri-none')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.htri-dial .odial-play')).toBeDisabled(); await expect(page.locator('.htri-acts button:visible', { hasText: 'Shuffle' })).toBeDisabled();
  await page.locator('.htri-dial .odial-item').nth(1).click(); await expect(page.locator('.htri-acts > :visible')).toHaveCount(5, { timeout: 10_000 });
  // a low wide window with the menu open: too narrow for two columns, so one, and every button on its row inside it
  await page.setViewportSize({ width: 840, height: 525 }); await page.waitForTimeout(700);
  const tight = await page.evaluate(() => { const b = (s: string) => document.querySelector(s)!.getBoundingClientRect(), acts = [...document.querySelectorAll('.htri-acts > *')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    return { out: Math.max(...acts.map((r) => r.right)) - b('.htri-dial').right, rows: new Set(acts.map((r) => Math.round(r.bottom))).size, over: document.documentElement.scrollWidth - innerWidth }; });
  expect(tight.out).toBeLessThanOrEqual(1); expect(tight.rows).toBe(1); expect(tight.over).toBeLessThanOrEqual(1);
  // 4m3 (27 Dec): quiet icons without a word on them, each with its name for a screen reader and a tip; a row's heart and menu are there without the mouse
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(500); await page.mouse.move(5, 400);
  const said = await page.locator('.htri-acts > :visible').evaluateAll((l) => l.map((e) => [e.getAttribute('aria-label'), !!e.getAttribute('title') && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) >= 44 && !(e.querySelector('span') as HTMLElement).offsetParent]));
  expect(said.map((x) => x[0])).toEqual(['Shuffle', 'Play next', 'Spin', 'See all', 'Playing now']); expect(said.every((x) => x[1])).toBe(true);
  expect(Number(await page.locator('.htri-sel li.track:visible button[aria-label^="More for"]').first().evaluate((e) => getComputedStyle(e).opacity))).toBeGreaterThan(.5);
  // a narrow window, as the phone's Home: Play only on the cover, the songs and Shuffle either side of the name, two songs, the picks one row
  for (const w of [390, 360, 320]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.mouse.move(1, 1); await page.waitForTimeout(700);   // (a button under the mouse stands a few pixels bigger)
    const a = await look(page); console.log(w, JSON.stringify(a));
    expect([w, a.actRows, a.actsOver, a.page, a.spread <= 1, a.boxes.length, a.cards === a.dial]).toEqual([w, 1, false, true, true, 0, true]); expect(a.n).toBeLessThanOrEqual(12); expect(a.rows).toBe(2);
    const top = await page.evaluate(() => { const b = (s: string) => document.querySelector(s)!.getBoundingClientRect(), t = b('.htri-title'), q = b('.htri-queue-btn'), s = b('.htri-sel-text .htri-shuf');
      return { sides: q.right <= t.left && s.left >= t.right, tap: Math.min(q.width, q.height, s.width, s.height), plays: [...document.querySelectorAll('.htri-dial .odial-play')].filter((e) => (e as HTMLElement).offsetParent).length,
        tiles: new Set([...document.querySelectorAll('.htri-tile')].filter((e) => (e as HTMLElement).offsetParent).map((e) => (e as HTMLElement).offsetTop)).size, shelf: b('.home-hero ~ .shelf').top }; });
    console.log(w, JSON.stringify(top)); expect([w, top.sides, top.plays, top.tiles, top.tap >= 44]).toEqual([w, true, 1, 1, true]);
    // (the half circle may have turned to another list since the wide window: its own number)
    total = Number((await page.locator('.htri-list-head').innerText()).replace(/\D+/g, '')); expect(total).toBeGreaterThan(2);
    const songs = page.locator('.htri-queue-btn'); await songs.click(); await expect(rows).toHaveCount(total);
    for (const word of ['Spin', 'See all', 'Playing now']) await expect(page.locator('.htri-sel-text .htri-more', { hasText: word })).toBeVisible();
    await songs.click(); await expect(rows).toHaveCount(2); await expect(page.locator('.htri-sel-text .htri-more').first()).toBeHidden();
    await page.screenshot({ path: `test-results/shots/4a1-${w}.png` });
  }
});

// 4e8 (23 Dec): under the half circle there is room for more than Play and Shuffle: Play next, and for the song that is on the ways back, on and into the player
test('4e8: the buttons under the half circle do what they say, for a pick and for the song that is on', async ({ page }) => {
  test.setTimeout(120_000);
  await seed(); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/playlist/tw1'); await page.locator('.tracks .track-main').first().click(); await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  await page.waitForTimeout(2500);   // (the place in the queue is kept a moment later; left sooner, Home has no song that is on)
  await page.goto('/'); await setupDone(page);
  const under = page.locator('.htri-acts.under'), title = page.locator('.htri-title');
  await under.locator('.htri-back-now').click({ timeout: 8000 }).catch(() => { });   // (the half circle may have taken the middle by itself, a moment after the page opens)
  await expect(under.locator(':scope > *')).toHaveText(['Shuffle', 'Previous', 'Next', 'Open player']);
  const was = await title.innerText(); await under.getByRole('button', { name: 'Next' }).click(); await expect(title).not.toHaveText(was, { timeout: 10_000 });
  // a random pick plays next: the first of what comes after the song that is on
  const tile = page.locator('.htri-tile:visible').first(); await tile.click(); await expect(under.getByRole('button', { name: 'Play next' })).toBeEnabled();
  await under.getByRole('button', { name: 'Play next' }).click(); await expect(page.locator('.toast')).toContainText('plays next');
  await under.getByRole('button', { name: 'Shuffle' }).focus(); await page.keyboard.press('Tab'); await expect(under.getByRole('button', { name: 'Play next' })).toBeFocused();
  await under.locator('.htri-back-now').click(); await under.getByRole('button', { name: 'Open player' }).click(); await expect(page.getByRole('button', { name: 'Close Now Playing' })).toBeVisible({ timeout: 10_000 });
});
