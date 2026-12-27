import { test, expect, Page } from '@playwright/test';
import { uneven } from './even-gaps';
import { ownServer } from './own-server';

// The owner (1 Nov, before 1.0): "…", with no spacing bugs. Every main page at small and
// large phones, a tablet, a phone on its side and a short laptop: nothing scrolls sideways, no button pokes out of the window, no two buttons of the
// player overlap, and the full-screen player's controls are on screen. 4m7: and like things stand evenly spaced (even-gaps.ts).

async function signIn(page: Page, base = '') {
  await page.goto(base + '/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1200);
}

const sizes: [string, number, number][] = [
  ['small phone', 320, 568], ['phone', 360, 740], ['S22', 384, 854], ['big phone', 430, 932],
  ['phone on its side', 844, 390], ['tablet', 768, 1024], ['short laptop', 1280, 640],
  // the landscape sweep (team log: never done): a big phone and a tablet on their sides too
  ['big phone on its side', 915, 412], ['tablet on its side', 1180, 820],
];
const pages = ['/', '/search', '/songs', '/albums', '/playlists', '/favorites', '/settings', '/import', '/account', '/devices'];

/** Buttons and links whose box reaches outside the window sideways (hidden ones and ones inside a sideways-scrolling row don't count). */
async function poking(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const scrollsSideways = (e: Element | null): boolean => {
      for (let p = e?.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if ((s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden') && p.scrollWidth > p.clientWidth + 1) return true; }
      return false;
    };
    return [...document.querySelectorAll('button, a, input, select')].filter((e) => {
      const el = e as HTMLElement; if (!el.offsetParent || getComputedStyle(el).visibility === 'hidden') return false;
      const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
      return (r.left < -1 || r.right > w + 1) && !scrollsSideways(el);
    }).slice(0, 8).map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || e.tagName).trim().slice(0, 40));
  });
}

for (const [name, w, h] of sizes) {
  test.describe(`fits a ${name} (${w} x ${h})`, () => {
    test.beforeEach(async ({ page }) => { await page.setViewportSize({ width: w, height: h }); await signIn(page); });

    test('every main page: no sideways scroll, nothing pokes out', async ({ page }) => {
      const bad: string[] = [];
      for (const p of pages) {
        await page.goto(p); await page.waitForLoadState('load'); await page.waitForTimeout(700);
        // a row still sliding in is a little wider than its place for a moment: what is left after two seconds is wrong
        let sw = 0, out: string[] = [];
        for (let i = 0; i < 8; i++) {
          sw = await page.evaluate(() => document.documentElement.scrollWidth); out = await poking(page);
          if (sw <= w + 1 && !out.length) break;
          await page.waitForTimeout(250);
        }
        if (sw > w + 1) bad.push(`${p}: page is ${sw} wide`);
        if (out.length) bad.push(`${p}: ${out.join(', ')}`);
      }
      expect(bad).toEqual([]);
    });

    test('the full-screen player fits: its controls on screen, none overlapping', async ({ page }) => {
      await page.goto('/songs');
      await page.locator('.tracks .track-main').first().click();
      await expect(page.locator('.player')).toBeVisible();
      await page.locator('.player .bar-song').click();
      await expect(page.locator('.ls')).toBeVisible();
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth, vh = window.innerHeight;
        const els = [...document.querySelectorAll('.ls-transport button, .ls-play, .ls-actions button')].filter((e) => (e as HTMLElement).offsetParent !== null);
        const boxes = els.map((e) => ({ n: e.getAttribute('aria-label') || (e as HTMLElement).innerText.trim() || e.className, b: e.getBoundingClientRect() }));
        const off = boxes.filter(({ b }) => b.left < -1 || b.right > vw + 1 || b.top < -1 || b.bottom > vh + 1).map((x) => x.n);
        const over: string[] = [];
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i].b, b = boxes[j].b;
          if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) over.push(`${boxes[i].n} / ${boxes[j].n}`);
        }
        return { off, over, sw: document.documentElement.scrollWidth, vw };
      });
      expect(r.off).toEqual([]);
      expect(r.over).toEqual([]);
      expect(r.sw).toBeLessThanOrEqual(r.vw + 1);
      await page.screenshot({ path: `test-results/shots/fit-player-${w}x${h}.png` });
    });
  });
}

// 4m7: like things stand evenly spaced, on every page at many sizes. A server of its own with something on the pages (playlists, favourites, plays), so what is
// looked at does not depend on the specs run before; each page is loaded once and pulled to every size.
// (six of the sizes above and a PC's: each more costs some 12 s)
const GAP_SIZES = [[320, 568], [384, 854], [844, 390], [768, 1024], [1280, 640], [1920, 1080]];
const PAGES = [...pages, '/library', '/artists', '/genres', '/charts', '/recent', '/radio', '/jam', '/downloads', '/explore', '/headphones', '/search?q=brass',
  '/artist/The%20Prodigy', '/genre/Electronic', '/playlist/ev0'];
async function furnish(mock: string) {
  const auth = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
  const items = (await (await fetch(`${mock}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=60`, { headers: auth })).json()).Items as any[];
  const songs = items.map((x) => ({ p: `${mock}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? '' })), now = Date.now();
  const profile = { v: 2, updated: now, services: {}, adminGuided: true, welcomed: true, favorites: songs.slice(0, 12).map((s) => ({ ...s, w: now })), history: songs.slice(12, 36).map((s, i) => ({ ...s, w: now - i * 3_600_000 })),
    playlists: Array.from({ length: 9 }, (_, i) => ({ id: `ev${i}`, n: `Even List ${i + 1}`, m: now - i * 1000, jf: null, tracks: songs.slice(i * 6, i * 6 + 6) })) };
  expect((await fetch(`${mock}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: auth, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) })).ok).toBeTruthy();
}

test('like things are evenly spaced on every page at many sizes', async ({ page }) => {
  test.setTimeout(300_000);
  const own = await ownServer();
  try {
    await furnish(own.mock); await signIn(page, own.base);
    const bad = new Map<string, string[]>();
    const look = async (page: Page, where: string) => {
      for (const [w, h] of GAP_SIZES) {
        await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(100);
        // (what is still being set for the new size is looked at again)
        let found = await uneven(page); if (found.length) { await page.waitForTimeout(700); found = await uneven(page); }
        for (const line of found) { const [, what, px] = line.match(/^(.*?) ([\d, -]+ px)$/)!; const k = `${where}: ${what}`; bad.set(k, [...(bad.get(k) ?? []), `${w}x${h} ${px}`]); }
      }
    };
    const open = async (page: Page, p: string) => { await page.goto(own.base + p); await page.locator('html[data-live]').waitFor({ state: 'attached' }); await page.waitForTimeout(600); };
    // three tabs share the pages, so it takes a third of the time
    const todo = [...PAGES];
    await Promise.all([page, await page.context().newPage(), await page.context().newPage()].map(async (tab) => { for (let p = todo.shift(); p; p = todo.shift()) { await open(tab, p); await look(tab, p); } }));
    await page.bringToFront();
    await open(page, '/albums'); await page.locator('main a.card[href^="/album/"]').first().click(); await page.locator('main .track-main').first().click();
    await expect(page.locator('.player')).toBeVisible(); await look(page, 'an album, playing');
    await page.locator('.player .bar-song').click(); await expect(page.locator('.ls')).toBeVisible(); await page.waitForTimeout(900); await look(page, 'Now Playing');
    expect([...bad].sort().map(([k, v]) => `${k}: ${v.slice(0, 4).join('; ')}${v.length > 4 ? ` (+${v.length - 4} sizes)` : ''}`)).toEqual([]);
  } finally { await own.stop(); }
});

// the check itself, on a made-up page: an even row and grid pass, one card pushed 10 px along and one row set lower are both said
test('the even-gaps check sees an uneven row', async ({ page }) => {
  await page.setContent(`<style>body{margin:0}.g{display:grid;grid-template-columns:repeat(3,100px);gap:12px}.c{height:60px}</style>
    <div class="g">${'<div class="c">x</div>'.repeat(9)}</div>`);
  expect(await uneven(page)).toEqual([]);
  await page.addStyleTag({ content: '.c:nth-child(2){margin-left:10px;width:90px}.c:nth-child(n+7){position:relative;top:9px}' });
  expect(await uneven(page)).toEqual(['div.g > div.c: gaps in a row 22, 12 px', 'div.g > div.c: gaps between rows 12, 21 px']);
});
