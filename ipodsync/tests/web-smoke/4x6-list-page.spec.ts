import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 4x6, 4n0 (drawing K), 4y7: a playlist's, made list's and album's cover, and Liked songs', lies behind the top of the page with the name on it; as the page scrolls the header folds into a
// bar: the name, Play right after it, More at the far end. Phone, smallest phone and PC.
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
  await page.goto(url); await ws; await expect(page.locator('header.fold-head .pb-play')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.timeline === document.timeline && a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime as number)
    && ((a.effect as KeyframeEffect).target as Element | null)?.closest('main')).length)).toBe(0);
  await page.waitForTimeout(300);
}
const look = (page: Page) => page.evaluate(() => {
  const r = (e: Element | null) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const head = document.querySelector('header.fold-head')!, h1 = head.querySelector('h1')!;
  const range = document.createRange(); range.selectNodeContents(h1);
  const lines = [...range.getClientRects()];
  const art = [...head.querySelectorAll(':scope > :is(.pl-mosaic, .pl-cover, .detail-cover)')].find((e) => getComputedStyle(e).display !== 'none')!;
  const top = (e: Element | null) => { if (!e) return false; const b = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); };
  const more = head.querySelector('.pb-more > .pb-sq'), play = head.querySelector('.pb-play');
  const cut = [...head.querySelectorAll('h1, p, button span, a')].filter((e) => getComputedStyle(e).textOverflow === 'ellipsis' && (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1).length;
  const row = document.querySelector('main .tracks .track');
  return { W: innerWidth, side: document.documentElement.scrollWidth > innerWidth + 1, head: r(head)!, art: r(art)!, h1: r(h1)!, words: { l: Math.min(...lines.map((x) => x.left)), r: Math.max(...lines.map((x) => x.right)), t: Math.min(...lines.map((x) => x.top)), b: Math.max(...lines.map((x) => x.bottom)) },
    play: r(play)!, more: r(more)!, back: r([...document.querySelectorAll('.topbar .frame-back')].find((e) => (e as HTMLElement).offsetParent) ?? null), topbar: r(document.querySelector('.topbar'))!, row: r(row),
    hit: (() => { const b = play!.getBoundingClientRect(); const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e?.tagName + '.' + e?.getAttribute('class'); })(),
    pressPlay: top(play), pressMore: top(more), shuffle: getComputedStyle(head.querySelector('.page-buttons > .pb-sq')!).visibility, cut, barTitle: !!(document.querySelector('.topbar .frame-title') as HTMLElement | null)?.offsetParent };
});
const scrollTo = async (page: Page, y: number) => { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(250); };

for (const [w, h] of [[390, 844], [320, 640], [1440, 900]] as const) {
  test(`the header folds into a bar with Play right after the name (${w})`, async ({ page }) => {
    test.setTimeout(150_000); await seed(); await page.setViewportSize({ width: w, height: h }); await signIn(page);
    await page.goto('/albums'); const album = (await page.locator('main a[href^="/album/"]').first().getAttribute('href'))!;
    const phone = w < 761;
    for (const [name, url] of [['playlist', '/playlist/p1'], ['liked', '/favorites'], ['long', '/playlist/p2'], ['album', album], ['made', '/made/made%3Agenre%3Aelectronic']]) {
      await open(page, url);
      const at = `${name} ${w}`, a = await look(page);
      expect(a.side, `${at}: nothing beside the screen`).toBe(false);
      expect(a.cut, `${at}: no cut text`).toBe(0);
      expect(a.barTitle, `${at}: the name stands once`).toBe(false);
      expect(a.art.h, `${at}: the cover is big`).toBeGreaterThanOrEqual(phone ? 270 : 320);
      expect(a.art.w, `${at}: the cover is as wide as the page`).toBeGreaterThanOrEqual(a.head.w - 1);
      if (!phone) expect(a.head.r - a.head.l, `${at}: the whole width of the page`).toBeGreaterThanOrEqual(w - 240 - 20);
      if (!phone && a.row) expect(a.row.r, `${at}: the songs use the width`).toBeGreaterThanOrEqual(w - 80);
      expect([a.pressPlay, a.pressMore], `${at}: Play and More can be pressed`).toEqual([true, true]);
      expect(a.words.b, `${at}: the name above the buttons`).toBeLessThanOrEqual(a.play.t + 2);
      await page.screenshot({ path: `test-results/shots/4x6-${name}-${w}-top.png` });

      // half way, then all the way down (a short list scrolls no further than it is long: the page is made longer for the measure)
      await page.evaluate(() => { document.querySelector<HTMLElement>('main.content')!.style.minHeight = '3000px'; document.querySelector<HTMLElement>('header.fold-head')!.parentElement!.style.minHeight = '3000px'; });
      await scrollTo(page, 120);
      await page.screenshot({ path: `test-results/shots/4x6-${name}-${w}-half.png` });
      await scrollTo(page, 900);
      const b = await look(page), bar = phone ? { t: 0, b: b.topbar.b } : { t: b.topbar.b, b: b.topbar.b + 76 };
      await page.screenshot({ path: `test-results/shots/4x6-${name}-${w}-folded.png` });
      expect(Math.abs(b.head.b - bar.b), `${at}: the header ends as a bar`).toBeLessThanOrEqual(1);
      for (const [what, box] of [['the name', b.words], ['Play', b.play], ['More', b.more]] as const) {
        expect(box.t, `${at}: ${what} in the bar (top)`).toBeGreaterThanOrEqual(bar.t - 1);
        expect(box.b, `${at}: ${what} in the bar (foot)`).toBeLessThanOrEqual(bar.b + 1);
        expect(box.r, `${at}: ${what} on the screen`).toBeLessThanOrEqual(w + .5);
      }
      expect(b.play.l - b.words.r, `${at}: Play right after the name, ${JSON.stringify([b.words, b.play])}`).toBeGreaterThanOrEqual(4);
      expect(b.play.l - b.words.r, `${at}: Play right after the name, ${JSON.stringify([b.words, b.play])}`).toBeLessThanOrEqual(16);
      expect(b.more.l, `${at}: More after Play`).toBeGreaterThanOrEqual(b.play.r);
      if (phone) expect(b.words.l, `${at}: the name beside Back`).toBeGreaterThanOrEqual(b.back!.r);
      expect([b.pressPlay, b.pressMore], `${at}: both can be pressed in the bar, over Play: ${b.hit}`).toEqual([true, true]);
      expect(b.shuffle, `${at}: Shuffle goes with the cover`).toBe('hidden');
      expect(b.side, at).toBe(false);

      if (name === 'playlist') {
        // More hangs under the bar, on the screen; the bar's Play plays
        const head = page.locator('header.fold-head');
        await head.locator('.pb-more > .pb-sq').click();
        await page.waitForTimeout(600);   // (the card opens with a little motion)
        const menu = (await page.locator('.pb-menu').boundingBox())!;
        expect(menu.x, `${at}: the More card on the screen`).toBeGreaterThanOrEqual(0); expect(menu.x + menu.width).toBeLessThanOrEqual(w + .5);
        expect(menu.y, `${at}: under More`).toBeGreaterThanOrEqual(b.more.b - 1); expect(menu.y).toBeLessThan(b.more.b + 40);
        await page.keyboard.press('Escape'); await expect(page.locator('.pb-menu')).toHaveCount(0);
        await head.locator('.pb-play').click();
        await expect(head.locator('.pb-play')).toHaveAccessibleName(/^Pause ./, { timeout: 15_000 });
        expect(await page.evaluate(() => scrollY), `${at}: Play does not move the page`).toBeGreaterThan(800);
        // and back up: all as it was
        await scrollTo(page, 0);
        const c = await look(page);
        expect([Math.round(c.words.l), c.shuffle], `${at}: unfolded again`).toEqual([Math.round(a.words.l), 'visible']);
      }
    }
  });
}

test('with less motion asked for, it is either whole or folded', async ({ page }) => {
  test.setTimeout(90_000); await seed(); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
  await open(page, '/playlist/p1'); await page.evaluate(() => { document.querySelector<HTMLElement>('main.content')!.style.minHeight = '3000px'; document.querySelector<HTMLElement>('header.fold-head')!.parentElement!.style.minHeight = '3000px'; });
  await scrollTo(page, 100);
  expect(await page.locator('header.fold-head h1').evaluate((e) => (e as HTMLElement).style.transform)).toBe('');
});

// 1 Jan: a page with a few songs scrolled less than the header needs, so its end stood halfway through the fold: the name over the buttons, half of them gone
test('the end of a short list is the whole bar, never half a fold', async ({ page }) => {
  test.setTimeout(90_000); await seed(); await signIn(page);
  for (const [w, h] of [[1440, 900], [390, 844], [320, 640], [1440, 1400]] as const) for (const url of ['/playlist/p1', '/made/made%3Agenre%3Aelectronic']) {
    await page.setViewportSize({ width: w, height: h }); await open(page, url);
    await scrollTo(page, 5000); await scrollTo(page, 5000);
    const r = await page.evaluate(() => ({ y: scrollY, folded: document.querySelector('header.fold-head')!.classList.contains('folded') }));
    expect(r.y === 0 || r.folded, `${url} ${w}x${h}: ${JSON.stringify(r)}`).toBe(true);
  }
});

// 1 Jan: halfway through the fold the album's name came down over the artist's, still fading
test('no moment of the fold shows the name over the lines under it', async ({ page }) => {
  test.setTimeout(120_000); await seed(); await page.setViewportSize({ width: 320, height: 640 }); await signIn(page);
  await page.goto('/albums'); const album = (await page.locator('main a[href^="/album/"]').first().getAttribute('href'))!;
  for (const url of [album, '/playlist/p2']) {
    await open(page, url);
    await page.evaluate(() => { document.querySelector<HTMLElement>('main.content')!.style.minHeight = '3000px'; document.querySelector<HTMLElement>('header.fold-head')!.parentElement!.style.minHeight = '3000px'; });
    for (let y = 0; y <= 300; y += 6) {
      await page.evaluate((y) => window.scrollTo(0, y), y);
      const over = await page.evaluate(() => new Promise<string[]>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
        const head = document.querySelector('header.fold-head')!;
        const texts = (e: Element) => { const out: DOMRect[] = [], walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n: Node | null;
          while ((n = walk.nextNode())) { if (!n.textContent!.trim()) continue; const r = document.createRange(); r.selectNodeContents(n); out.push(...r.getClientRects()); } return out; };
        const name = texts(head.querySelector('h1')!);
        done([...head.querySelectorAll<HTMLElement>('.detail-artist, .pl-facts, .detail-facts, .k-slots')].filter((e) => getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > .05)
          .filter((e) => texts(e).some((a) => name.some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3))).map((e) => e.className));
      }))));
      expect(over, `${url} scrolled ${y}`).toEqual([]);
    }
  }
});
