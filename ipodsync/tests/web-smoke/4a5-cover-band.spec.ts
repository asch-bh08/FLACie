import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4a4, 4a5, 4a6 (22 Dec): on a wide window a playlist's covers (an album's one, soft, with the sharp one beside the name) lie across the whole top with
// a big name, the facts and the buttons on them, and the first song starts no lower than with the header without them (304 px: the 192 px cover and 16 under it, 4d3). Narrow windows keep the
// compact header. The buttons are the wide window's (4d3): Play 80, the others 56; 48 on narrow ones.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const LONG = 'Songs for a Very Long Walk Home Through the City When It Rains and Nobody Else Is Awake';
async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items as any[];
  const albums = [...new Set(items.filter((x) => /^s\d+$/.test(x.Id)).map((x) => x.Album))].map((al) => items.filter((x) => x.Album === al));
  const pl = (id: string, n: string, from: number, k: number, songs: number) => ({ id, n, m: Date.now(), jf: null, tracks: Array.from({ length: songs }, (_, i) => albums[from + i % k][Math.floor(i / k) % 4]).map((x) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists[0] })) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: [], adminGuided: true, welcomed: true, playlists: [pl('b1', 'One Record', 0, 1, 4), pl('b2', 'Two of a Kind', 1, 2, 8), pl('b3', 'Three Records', 3, 3, 12), pl('b4', LONG, 2, 6, 24)] };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
const look = (page: Page) => page.evaluate(() => {
  const box = (s: string) => { const e = [...document.querySelectorAll(s)].find((x) => (x as HTMLElement).offsetParent); return e ? e.getBoundingClientRect() : null; }, band = document.querySelector('.pg-band') as HTMLElement | null;
  const sq = [...document.querySelectorAll('.page-buttons .pb-sq')].map((e) => e.getBoundingClientRect()), play = box('.page-buttons .pb-play')!, first = box('main .tracks .track')!, h1 = box('.page-c h1')!;
  return { row: Math.round(first.top), band: band?.offsetParent ? { n: [...band.querySelectorAll(':scope > .cover')].filter((c) => (c as HTMLElement).offsetWidth > 40).length, top: Math.round(band.getBoundingClientRect().top), right: Math.round(band.getBoundingClientRect().right), wide: Math.round(band.getBoundingClientRect().width) } : null,
    sharp: Math.round(box('.pl-cover, .cover.detail-cover')?.width ?? 0), play: [play.width, play.height], sq: sq.map((r) => [r.width, r.height]), drawn: getComputedStyle(document.querySelector('.page-buttons .pb-sq')!).padding,
    gaps: sq.slice(1).map((r, i) => Math.round(r.left - sq[i].right)), clear: Math.round((play.left > sq[0].left ? play.left - sq.at(-1)!.right : sq[0].left - play.right) + parseFloat(getComputedStyle(document.querySelector(".page-buttons .pb-sq")!).paddingLeft)) /* (between what is drawn: a small one has a clear edge of 4 px) */, line: new Set([play, ...sq].map((r) => Math.round(r.top + r.height / 2))).size,
    h1: Math.round(parseFloat(getComputedStyle(document.querySelector('.page-c h1')!).fontSize)), under: h1.bottom <= play.top + 1 && play.bottom <= first.top, page: document.documentElement.scrollWidth <= innerWidth + 1 };
});

/** The page has slid in: measured during its opening motion the header stood 16 px too low (23 Dec). Motions that follow the scroll or never end do not count. */
const still = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.timeline === document.timeline && a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime as number)
  && ((a.effect as KeyframeEffect).target as Element | null)?.closest('main')).length), { message: 'the page has slid in' }).toBe(0);

test('4a5: the covers across the top on a wide window, the songs no lower, the compact header on a narrow one', async ({ page }) => {
  test.setTimeout(150_000); await seed(); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page);
  await page.goto('/albums'); const album = await page.locator('main a[href^="/album/"]').first().getAttribute('href');
  for (const [url, covers] of [['/playlist/b1', 1], ['/playlist/b2', 4], ['/playlist/b3', 4], ['/playlist/b4', 4], [album!, 1]] as const) {   // (two or three albums go round again: always four, 23 Dec)
    await page.goto(url); await expect(page.locator('main .tracks .track').first()).toBeVisible({ timeout: 20_000 });
    await still(page);
    for (const [w, h] of [[1920, 950], [1440, 900], [1366, 768], [1200, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350); const a = await look(page), at = `${url} ${w}`;
      expect(a.row, `${at}: the first song`).toBeLessThanOrEqual(304);
      expect([a.band?.n, a.band?.top, a.band?.right], `${at}: the band`).toEqual([covers, 0, w]);
      expect(a.sharp, `${at}: the sharp cover`).toBe(covers === 1 ? 192 : 0);
      expect([a.under, a.page, a.line], at).toEqual([true, true, 1]); expect(a.h1, at).toBeGreaterThanOrEqual(url.endsWith('b4') ? 50 : 76);
      expect([a.play[0] >= 200, a.play[1] >= 56, a.drawn], `${at}: a long Play (4a6)`).toEqual([true, true, '0px']); expect(a.clear, at).toBeGreaterThanOrEqual(16);
      expect(await page.evaluate(() => { const r = document.querySelector('.rail')!, h = document.querySelector('.page-c h1') as HTMLElement, c = getComputedStyle(h); return [Number(getComputedStyle(r).zIndex) >= 1, c.overflowY !== 'hidden' || parseFloat(c.paddingBottom) >= 5]; }), `${at}: the menu over the covers, the name's last line whole`).toEqual([true, true]);
    }
    await page.mouse.move(700, 700); await page.waitForTimeout(400);
    if (url === '/playlist/b4') {   // the shade lies over the covers, so the name can be read on a light one too: the stand-in's covers are one flat blue, 205 bright
      const shot = (await page.screenshot({ clip: { x: 236, y: 70, width: 30, height: 30 } })).toString('base64');
      const blue = await page.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas').getContext('2d')!; c.drawImage(i, 0, 0); return c.getImageData(15, 15, 1, 1).data[2]; }, shot);
      expect(blue, 'the covers are shaded behind the name').toBeLessThan(120);
    }
    await page.screenshot({ path: `test-results/shots/4a5-${url.split('/').pop()!.slice(0, 2)}.png` });
    for (const [w, h] of [[1024, 768], [390, 844], [320, 640]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(350); const a = await look(page), at = `${url} ${w}`;
      expect([a.band, a.line, a.page], at).toEqual([null, 1, true]); expect(a.sq.every(([x, y]) => x === 48 && y === 48), at).toBe(true);
      if (url.startsWith('/playlist')) await expect(page.locator('.pl-mosaic .cover'), at).toHaveCount(covers === 1 ? 0 : 4);
      expect(new Set(a.gaps).size, at).toBeLessThanOrEqual(1); expect(a.clear, at).toBeGreaterThanOrEqual(16);
    }
  }
});
