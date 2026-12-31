import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4f0 (23 Dec): the songs beside the half circle end on the line the random picks end on, for a pick of no, one, a few or many songs, and while a song
// plays with nothing after it. A short one is followed by songs that go with it, none of them twice.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const LISTS: [string, number][] = [['None', 0], ['One', 1], ['Four', 4], ['Six', 6], ['Seven', 7], ['Thirty', 30]];
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=120`, { headers: AUTH })).json()).Items as any[];
  const song = (i: number) => ({ p: `${MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  let m = Date.now();
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], adminGuided: true, welcomed: true, playlists: LISTS.map(([n, k]) => ({ id: 'ev' + k, n, m: m -= 1000, jf: null, tracks: Array.from({ length: k }, (_, i) => song(i)) })) };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}
const ends = (page: Page) => page.evaluate(() => {
  const seen = (e: Element) => (e as HTMLElement).offsetParent !== null, foot = (e: Element) => e.getBoundingClientRect().bottom;
  const rows = [...document.querySelectorAll('.htri-mid li.track')].filter(seen), names = rows.map((r) => r.querySelector('.track-main')!.getAttribute('aria-label'));
  for (const r of rows) for (const a of r.getAnimations()) a.finish();   // (a row that comes in rises 14 px into its place)
  return { gap: Math.round(foot(document.querySelector('.htri-mid')!) - Math.max(0, ...rows.map(foot))), rows: rows.length, high: rows.map((r) => Math.round(r.getBoundingClientRect().height)),
    twice: names.length - new Set(names).size, rest: [...document.querySelectorAll('.htri-rest li.track')].filter(seen).length, spill: document.querySelector('.htri-mid')!.scrollHeight - document.querySelector('.htri-mid')!.clientHeight };
});
async function check(page: Page, what: string, bad: string[]) {
  for (const [w, h] of [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1024, 768]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(600);
    // read once the column stands still: on a busy machine it was read while it was being set for the new size, 11 px over, and right a moment later (24 Dec)
    let a = await ends(page); for (let i = 0; i < 12; i++) { await page.waitForTimeout(250); const b = await ends(page), same = JSON.stringify(a) === JSON.stringify(b); a = b; if (same) break; }
    const s = `${what} ${w}: ${JSON.stringify(a)}`;
    if (a.gap < -2 || a.gap > 14 || a.twice || a.spill > 2 || Math.min(...a.high) < 53) bad.push(s);
  }
}
test('4f0: the songs end level with the picks, however few there are', async ({ page }) => {
  test.setTimeout(240_000);
  await seed(); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  await page.goto('/'); await setupDone(page);
  await page.locator('.htri-tabs button', { hasText: 'Playlists' }).click();
  const bad: string[] = [];
  for (const [name, n] of LISTS) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const it = page.locator(`.htri-dial .odial-item[aria-label*="${name}"]`).first();
    // (pressed again when a busy machine redrew the row under the press: 26 Dec)
    await expect(async () => { await it.evaluate((b) => (b as HTMLElement).click()); await expect(page.locator('.htri-title')).toHaveText(name, { timeout: 4_000 }); }).toPass({ timeout: 24_000 });
    await check(page, name, bad);
    if (n > 20) expect((await ends(page)).rest, 'a long list needs no others').toBe(0);
  }
  expect(bad.join('\n')).toBe('');
  // a phone never shows the songs that go with it, so it is not sent them (24 Dec); turned or pulled wide, they come
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto('/'); await expect(page.locator('.htri-title')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.htri-rest')).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 }); await expect(page.locator('.htri-rest')).toHaveCount(1, { timeout: 10_000 });
  await page.goto('/'); await expect(page.locator('.htri-rest')).toHaveCount(1, { timeout: 20_000 });
  // one of them plays as any song does
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.htri-tabs button', { hasText: 'Playlists' }).click(); await page.locator('.htri-dial .odial-item[aria-label*="One"]').first().evaluate((b) => (b as HTMLElement).click()); await expect(page.locator('.htri-title')).toHaveText('One');
  await page.locator('.htri-rest .track-main:visible').first().click();
  await expect(page.locator('.player')).toHaveCount(1, { timeout: 20_000 });
  // the last song of a list, playing: it is in the bar, the pick and its songs stay as they were (4y8)
  await page.goto('/playlist/ev1'); await page.locator('.tracks .track-main').first().click(); await page.waitForTimeout(1500);
  await page.goto('/'); await expect(page.locator('.htri-sel')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => ends(page).then((a) => a.rows), 'songs beside it').toBeGreaterThan(3);
  await check(page, 'playing', bad); expect(bad.join('\n')).toBe('');
});
