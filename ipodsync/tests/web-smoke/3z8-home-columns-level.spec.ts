import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 3z8 (22 Dec): the songs under Home's half circle: no scroll bars, every button in one row, rows of one height, and the column ends level with
// Random picks, at every width, with a song playing and a long playlist picked.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const pl = (id: string, n: string, from: number, k: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: k }, (_, i) => song(from + i)) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [pl('tw1', 'Late Night Drive', 0, 30), pl('tw2', 'Gym Mix', 12, 26), pl('tw3', 'Sunday', 4, 25), pl('tw4', 'Throwbacks', 2, 27)], adminGuided: true, welcomed: true };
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
const look = (page: Page) => page.evaluate(() => {
  const q = (s: string) => document.querySelector(s) as HTMLElement, box = (e: Element) => e.getBoundingClientRect();
  const ol = q('.htri-sel > ol.tracks'), rows = [...ol.querySelectorAll('li.track')].map((r) => (r as HTMLElement).offsetHeight), acts = [...document.querySelectorAll('.htri-acts > *')];
  // (their places without the motion they come in with)
  const tiles = ([...document.querySelectorAll('.htri-tile')] as HTMLElement[]).filter((t) => t.offsetParent), g0 = q('.htri-tiles'), up = tiles[0].offsetParent === g0 ? 0 : g0.offsetTop;
  const last = box(g0).top + Math.max(...tiles.map((t) => t.offsetTop - up + t.offsetHeight)), cols = new Set(tiles.map((t) => t.offsetLeft)).size;
  return { list: Math.round(box(ol).bottom), tiles: Math.round(last), grid: Math.round(box(q('.htri-tiles')).bottom), shown: Math.round(ol.clientHeight / (parseFloat(ol.style.getPropertyValue('--row')) || rows[0]) * 10) / 10, heights: [...new Set(rows)].sort(), spread: Math.max(...rows) - Math.min(...rows), acts: acts.length,
    actRows: new Set(acts.map((a) => Math.round(box(a).top))).size, actsOver: acts.some((a) => a.scrollWidth > a.clientWidth + 1), bars: [ol, q('.htri-mid'), q('.htri-grid'), q('.htri-tiles')].some((e) => e.offsetWidth - e.clientWidth > 1 || e.offsetHeight - e.clientHeight > 1),
    sideways: ol.scrollWidth > ol.clientWidth + 2, whole: tiles.length % cols === 0, n: tiles.length, cols, page: document.documentElement.scrollWidth <= innerWidth + 1 };
});

test('3z8: the songs under the half circle end level with Random picks, no scroll bars, one row of buttons', async ({ page }) => {
  test.setTimeout(180_000);
  await seed(); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/playlist/tw1'); await page.locator('.tracks .track-main').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  const pause = page.locator('.player').getByRole('button', { name: 'Pause', exact: true }).first();
  await pause.evaluate((b) => (b as HTMLElement).click()).catch(() => { });
  await page.goto('/'); await setupDone(page);
  await page.locator('.htri-dial .odial-item').nth(1).click();
  await expect(page.locator('.htri-acts > *')).toHaveCount(5, { timeout: 10_000 });   // Play, Shuffle, Spin, See all, Playing now
  // one very long name must not make its row taller than the others
  await page.locator('.htri-sel li.track .track-title').nth(1).evaluate((e) => { e.textContent = 'A Very Long Song Name That Goes On And On (Extended Live Version From The Winter Tour) [Remastered]'; });
  await page.locator('.htri-sel li.track .track-sub').nth(1).evaluate((e) => { e.textContent = 'First Artist, Second Artist, Third Artist, Fourth Artist, Fifth Artist'; });
  const bad: string[] = [];
  for (const [w, h] of [[2560, 1300], [1920, 1080], [1600, 900], [1440, 900], [1366, 768], [1280, 720], [1024, 768], [800, 1100], [768, 1024]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
    const a = await look(page); console.log(`${w}x${h}`, JSON.stringify(a));
    await page.screenshot({ path: `test-results/shots/3z8-${w}.png` });
    if (Math.abs(a.list - a.grid) > 1 || Math.abs(a.tiles - a.grid) > 6) bad.push(`${w}: not level ${a.list} ${a.grid} ${a.tiles}`);
    if (a.spread > 1 || a.heights[0] < 54 || a.heights[0] > 84) bad.push(`${w}: rows ${a.heights}`);
    if (Math.abs(a.shown - Math.round(a.shown)) > 0.05 || a.shown < 2) bad.push(`${w}: ${a.shown} rows shown`);
    if (a.actRows !== 1 || a.actsOver) bad.push(`${w}: buttons`);
    if (a.bars || a.sideways || !a.page) bad.push(`${w}: scroll bars ${a.bars} ${a.sideways} ${a.page}`);
    if (!a.whole) bad.push(`${w}: ${a.n} covers in ${a.cols} columns`);
  }
  expect(bad).toEqual([]);
  // the wheel still goes through every song, and the fade at the foot goes at the end
  const ol = page.locator('.htri-sel > ol.tracks');
  await expect(ol).toHaveAttribute('data-more', '');
  await ol.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await expect(ol).not.toHaveAttribute('data-more', '');
  // a narrow window: still one row of buttons, twelve picks
  for (const w of [390, 360, 320]) {
    await page.setViewportSize({ width: w, height: 800 }); await page.waitForTimeout(600);
    const a = await look(page); console.log(w, JSON.stringify(a));
    expect([a.actRows, a.actsOver, a.page, a.spread <= 1]).toEqual([1, false, true, true]); expect(a.n).toBeLessThanOrEqual(12);
    await page.screenshot({ path: `test-results/shots/3z8-${w}.png` });
  }
});
