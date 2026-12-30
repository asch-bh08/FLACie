import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4n1 (27 Dec): a playlist had three different covers on Library, Playlists and its own page, each page choosing by a rule of its own; and the line under
// a card was in typewriter capitals on Playlists only. One rule now (SearchLayout.Picture): the same covers in the same order on every page.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items as any[];
  const albums = [...new Set(items.filter((x) => /^s\d+$/.test(x.Id)).map((x) => x.Album))].map((al) => items.filter((x) => x.Album === al));
  const pl = (id: string, n: string, from: number, k: number, songs: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: songs }, (_, i) => albums[from + i % k][Math.floor(i / k) % 4]).map((x) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists[0] })) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], adminGuided: true, welcomed: true, playlists: [pl('b1', 'One Record', 0, 1, 4), pl('b2', 'Two of a Kind', 1, 2, 8), pl('b3', 'Three Records', 3, 3, 12), pl('b4', 'Six Records', 2, 6, 24)] };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
/** Which covers a picture is made of, in order: the address of each without the size it is asked for in. */
const covers = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => [...e.querySelectorAll('img:not(.cover-under)'), ...(e instanceof HTMLImageElement ? [e] : [])].map((i) => decodeURIComponent(new URL(i.src).pathname)));

for (const [name, size] of [['pc', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const)
  test(`4n1: one playlist, one cover on Library, Playlists and its own page (${name})`, async ({ page }) => {
    test.setTimeout(120_000); await seed(); await page.setViewportSize(size); await signIn(page);
    const seen: Record<string, string[][]> = { b1: [], b2: [], b3: [], b4: [] }; const type: string[] = []; let lead = '';
    for (const [url, pic] of [['/library', '.lib-cover-pic'], ['/playlists', ':is(.lib-mosaic, .cover)']] as const) {
      // (read once the page is live: the copy the server draws first is replaced then)
      const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto(url); await ws; await page.waitForTimeout(800);
      // Library's first one is a card of its own (4n5), with the same picture (4y6)
      const led = url === '/library' ? await page.locator('.lib-lead-open').first().getAttribute('href', { timeout: 20_000 }) : null; if (led) lead = led.split('/').pop()!;
      for (const id in seen) {
        if (url === '/library' && id === lead) { await expect(page.locator('.lib-lead-cover img').first()).toBeVisible({ timeout: 20_000 }); seen[id].push(await covers(page, '.lib-lead-cover')); continue; }
        const card = `main a.card[href="/playlist/${id}"]`; await expect(page.locator(`${card} img`).first()).toBeVisible({ timeout: 20_000 });
        seen[id].push(await covers(page, `${card} ${pic}`));
      }
      type.push(await page.locator('main a.card[href^="/playlist/b"] .card-sub').first().evaluate((e) => { const c = getComputedStyle(e); return [c.fontFamily, c.textTransform, c.letterSpacing].join(' / '); }));
      await page.screenshot({ path: `test-results/shots/4n1-${name}${url.replace('/', '-')}.png` });
    }
    for (const id in seen) {
      await page.goto(`/playlist/${id}`); await expect(page.locator('main .tracks .track').first()).toBeVisible({ timeout: 20_000 });
      const own = id === 'b1' ? '.pl-hero > .pl-cover' : '.pl-hero > .pl-mosaic'; await expect(page.locator(own)).toBeVisible();
      seen[id].push(await covers(page, own));
      expect(seen[id][0].length, `${id}: covers`).toBe(id === 'b1' ? 1 : 4);
      expect(seen[id][1], `${id}: Playlists as Library`).toEqual(seen[id][0]); expect(seen[id][2], `${id}: its own page as Library`).toEqual(seen[id][0]);
    }
    // Home's half circle too (4y6): it showed the first song's cover
    await page.goto('/');
    for (const [id, n] of [['b1', 'One Record'], ['b4', 'Six Records']]) {
      await expect(page.locator(`.odial-item[title="${n}"] img`).first()).toBeAttached({ timeout: 20_000 }); await page.waitForTimeout(500);
      expect(await covers(page, `.odial-item[title="${n}"]`), `${id}: Home as Library`).toEqual(seen[id][0]);
    }
    await page.screenshot({ path: `test-results/shots/4y6-${name}-home.png` });
    expect(type[1], 'the line under a card is written as Library writes it').toBe(type[0]);
  });
