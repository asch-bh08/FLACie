import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4e9 (23 Dec, mockup A): the cover of a playlist, an album and an artist is Play. A press anywhere on it starts the songs, the next pauses, the next goes on;
// the round button on its corner says which. Shuffle, Share and More are three icons under the name. Every size, very long names, an empty list, a phone on its side.
test.use({ locale: 'en-GB' });
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const LONG = 'Songs for a Very Long Walk Home Through the City When It Rains and Nobody Else Is Awake';

async function seed() {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items as any[];
  const songs = items.filter((x) => /^s\d+$/.test(x.Id)), entry = (x: any) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist, l: x.Album });
  const pl = (id: string, n: string, from: any[]) => ({ id, n, m: Date.now(), jf: null, tracks: from.map(entry) });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: songs.slice(0, 9).map(entry), adminGuided: true, welcomed: true,
    playlists: [pl('p1', 'Late Night Drive', songs.filter((_, i) => i % 4 === 0).slice(0, 8)), pl('p2', LONG, songs.slice(0, 12)), pl('p3', 'Nothing Yet', []), pl('p4', 'One', songs.slice(0, 1))] };
  expect((await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}
async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
async function open(page: Page, url: string) {
  const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }).catch(() => null);
  await page.goto(url); await ws; await expect(page.locator('.page-c .pb-play')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.timeline === document.timeline && a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime as number)
    && ((a.effect as KeyframeEffect).target as Element | null)?.closest('main')).length)).toBe(0);
}
const COVER = '.page-c :is(.pl-mosaic, .detail-cover, .pl-cover)';
const look = (page: Page) => page.evaluate((sel) => {
  const r = (e: Element) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const cover = [...document.querySelectorAll(sel)].find((e) => (e as HTMLElement).offsetParent)!, row = document.querySelector('main .tracks > li, main .card');
  return { cover: r(cover), play: r(document.querySelector('.page-c .pb-play')!), h1: r(document.querySelector('.page-c h1')!), icons: [...document.querySelectorAll('.page-buttons .pb-sq')].map(r),
    boxed: [...document.querySelectorAll('.page-buttons .pb-sq')].filter((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)').length,
    drawn: r(document.querySelector('.page-buttons .pb-sq svg')!), row: row ? r(row) : null, side: document.documentElement.scrollWidth > innerWidth + 1,
    bottom: Math.min(innerHeight, ...[...document.querySelectorAll('.tabbar, .bottom-nav, .player')].filter((e) => (e as HTMLElement).offsetParent && getComputedStyle(e).position === 'fixed').map((e) => e.getBoundingClientRect().top).filter((y) => y > 100)) };
}, COVER);

test('the cover is Play: a press on its far corner starts the songs, the next pauses, the next goes on', async ({ page }) => {
  test.setTimeout(120_000); await seed(); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  for (const url of ['/playlist/p1', '/artist/Hires%20Lab', '/favorites', '/playlist/p2']) {
    await open(page, url);
    const play = page.locator('.page-c .pb-play'), c = (await look(page)).cover, press = () => page.mouse.click(c.l + c.w * .5, c.t + 12);
    await expect(play).toHaveAccessibleName(/^Play ./);
    await press(); await expect(play, 'it plays').toHaveAccessibleName(/^Pause ./, { timeout: 15_000 });
    const song = await page.locator('.player').innerText();
    await press(); await expect(play, 'it pauses').toHaveAccessibleName(/^Play ./);
    await press(); await expect(play, 'and goes on').toHaveAccessibleName(/^Pause ./);
    expect((await page.locator('.player').innerText()).split('\n')[0], 'the same song').toBe(song.split('\n')[0]);
  }
  // another list's cover says Play while this one is on
  await open(page, '/playlist/p2'); await expect(page.locator('.page-c .pb-play')).toHaveAccessibleName(/^Play ./);
  await open(page, '/playlist/p3'); await expect(page.locator('.page-c .pb-play'), 'an empty playlist').toBeDisabled();
});

test('it fits: every size, long names, one song, none, a phone on its side, big text', async ({ page }) => {
  test.setTimeout(170_000); await seed(); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  await page.goto('/albums'); const album = (await page.locator('main a[href^="/album/"]').first().getAttribute('href'))!;
  for (const url of ['/playlist/p1', '/playlist/p2', '/playlist/p3', '/playlist/p4', album, '/artist/Hires%20Lab', '/favorites']) {
    await page.setViewportSize({ width: 390, height: 844 }); await open(page, url);
    for (const [w, h, big] of [[1920, 950], [1440, 900], [1024, 768], [844, 390], [390, 844], [320, 640], [390, 844, 1]] as const) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate((b) => { document.documentElement.style.fontSize = b ? '130%' : ''; scrollTo(0, 0); }, big); await page.waitForTimeout(300);
      const a = await look(page), at = `${url} ${w}x${h}${big ? ' big text' : ''}`;
      expect(a.side, `${at}: nothing beside the screen`).toBe(false);
      // (Liked songs: a round Play in the middle of the last of its four squares, 4k2)
      if (url === '/favorites') { const r = a.cover.r - a.play.r, b = a.cover.b - a.play.b, side = a.cover.r - a.cover.l; expect(Math.abs(r - b), `${at}: Play in the middle of the last square`).toBeLessThanOrEqual(1); expect(r >= 0 && r <= side * .1 && a.play.l >= (a.cover.l + a.cover.r) / 2, `${at}: Play in the last square, ${JSON.stringify([a.play, a.cover])}`).toBe(true); }
      else expect([Math.round(a.play.r - a.cover.r), Math.round(a.play.b - a.cover.b)], `${at}: Play on the corner`).toEqual([8, 8]);
      expect(a.h1.l, `${at}: the name beside Play`).toBeGreaterThanOrEqual(a.play.r + 4); expect(a.h1.r, at).toBeLessThanOrEqual(w);
      expect(a.boxed, `${at}: plain icons on every page, Liked songs too (4h7)`).toBe(0);
      // "59 min" never as "59" and "min" on two lines: the facts break between one fact and the next (24 Dec)
      expect(await page.evaluate(() => { const p = document.querySelector('.page-c :is(.pl-facts, .detail-facts)')!, out: string[] = [], w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) for (const m of (n.textContent ?? '').matchAll(/\d+\s(songs?|albums?|min|h)\b/g)) { const r = document.createRange(); r.setStart(n, m.index!); r.setEnd(n, m.index! + m[0].length); if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) out.push(m[0]); } return out; }), `${at}: a number stays with its word`).toEqual([]);
      expect(a.icons.length, at).toBe(url === '/favorites' ? 2 : 3);   // (Liked songs are nobody else's: no Share there, 4h7)
      expect(Math.min(...a.icons.map((i) => Math.min(i.w, i.h))), `${at}: big enough to press`).toBeGreaterThanOrEqual(48);
      expect(Math.abs(a.drawn.l - a.h1.l), `${at}: the icons under the name's first letter`).toBeLessThanOrEqual(4);
      expect(a.icons[0].t, `${at}: under the name`).toBeGreaterThanOrEqual(a.h1.b); expect(a.icons.at(-1)!.r, at).toBeLessThanOrEqual(w);
      expect(a.icons[0].l, `${at}: Shuffle's press area does not lie under Play`).toBeGreaterThanOrEqual(a.play.r - .5);
      if (a.row && !url.endsWith('p3')) { expect(a.row.t, `${at}: the songs clear of Play`).toBeGreaterThan(a.play.b); if (!url.startsWith('/artist')) expect(a.row.b, `${at}: the first song on the first screen`).toBeLessThanOrEqual(a.bottom + 1); }
    }
  }
});

test('by keyboard: Escape in More goes back to More, and the ring stands round Play', async ({ page }) => {
  test.setTimeout(90_000); await seed(); await page.setViewportSize({ width: 1440, height: 900 }); await signIn(page); await open(page, '/playlist/p1');
  const more = page.locator('.page-buttons').getByRole('button', { name: 'More', exact: true }), play = page.locator('.page-c .pb-play');
  await expect(play, 'a screen reader hears what it plays').toHaveAccessibleName('Play Late Night Drive');
  await more.focus(); await page.keyboard.press('Enter'); await expect(page.locator('.pb-menu')).toBeFocused();
  await page.keyboard.press('Escape'); await expect(page.locator('.pb-menu')).toHaveCount(0); await expect(more).toBeFocused();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Shift+Tab'); await expect(play).toBeFocused();
  expect(await play.evaluate((e) => getComputedStyle(e).outlineOffset)).toBe('5px');
});

test('Jellyfin away for a moment: the page keeps its top, the cover is still there to press, and plays once Jellyfin is back', async ({ page }) => {
  test.setTimeout(120_000); await seed(); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  const outage = (ms: number) => fetch(`${MOCK}/__outage?ms=${ms}`); test.info().annotations.push({ type: 'why', description: 'the hard case of 4e9: an error under the top' });
  await open(page, '/playlist/p1');
  try {
    await outage(60_000);
    await open(page, '/playlist/p2');   // a page not opened before, with Jellyfin away
    const a = await look(page); expect(a.side).toBe(false); expect(a.icons.length).toBe(3); expect(a.h1.w).toBeGreaterThan(40);
    await page.screenshot({ path: 'test-results/4e9-away.jpg', type: 'jpeg', quality: 80 });
  } finally { await outage(0); }
  const play = page.locator('.page-c .pb-play'); await expect(play).toBeEnabled();
  await play.click(); await expect(play, 'it plays once Jellyfin answers again').toHaveAccessibleName(/^Pause ./, { timeout: 20_000 });
});
