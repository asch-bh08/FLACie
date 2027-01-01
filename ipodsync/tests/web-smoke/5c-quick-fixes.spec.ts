import { test, expect, type Page } from '@playwright/test';
import { setupDone } from './setup-done';

// 5b9 to 5d0 and 5d3 (1 Jan): the quick fixes on a PC, each measured and pictured (test-results/5c-*.png).
test.use({ locale: 'en-GB', viewport: { width: 1900, height: 940 } });
test.setTimeout(100_000);
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, AUTH = { authorization: 'MediaBrowser Token="mock-token"', 'content-type': 'application/json' };
const shot = (page: Page, name: string) => page.screenshot({ path: `${process.env.SHOTS || 'test-results'}/5c-${name}.png` });

async function signIn(page: Page) {
  await page.goto('/login'); await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1200);
  if (new URL(page.url()).pathname === '/') await setupDone(page);
}
async function live(page: Page, url: string) { const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 }); await page.goto(url); await ws; await page.waitForTimeout(700); }
const view = (page: Page, name: string) => page.getByTestId('np-view').getByRole('button', { name, exact: true });
const box = async (page: Page, q: string) => (await page.locator(q).first().boundingBox())!;

test('a station: the dial, its names, the top line, one row of parts, the sides changed', async ({ page }) => {
  await signIn(page); await live(page, '/radio');
  const keys = page.locator('.radio-tune .dab-key'); await expect(keys.nth(2)).toBeVisible({ timeout: 20_000 }); await page.waitForTimeout(1500);
  const named = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.dab-key')].filter((e) => e.offsetWidth).flatMap((e) => { const s = e.querySelector('span:last-child') as HTMLElement, k = e.getBoundingClientRect(), r = s.getBoundingClientRect();
    return !/[a-z]{2}/i.test(s.textContent!) || r.left < k.left - 1 || r.right > k.right + 1 || r.bottom > k.bottom + 1 || s.scrollWidth > s.clientWidth + 1 ? [s.textContent] : []; }));
  expect(await named(), 'every key has its whole name').toEqual([]); await shot(page, 'radio');
  await page.locator('.tuner-stop').filter({ hasText: 'Lab Two Songs UK' }).or(page.locator('.tuner-stop')).first().click();
  await expect(page.locator('.tuner-now').first()).toContainText('ON AIR', { timeout: 20_000 });
  await page.locator('.player .bar-song').click(); await view(page, 'Simple').click(); await expect(page.getByTestId('np-simple')).toBeVisible(); await page.waitForTimeout(1200);
  await expect(page.locator('.np-s .ls-onair, .np-s-face .dab-meter'), 'no meter (5b9)').toHaveCount(0);
  const look = async (w: number) => {
    await page.setViewportSize({ width: w, height: 940 }); await page.waitForTimeout(400);
    const top = await box(page, '.np-live-top'), sw = await box(page, '.np-view'), close = await box(page, '.ls-top > .ls-icon');
    expect(top.x, `${w}: after the close button`).toBeGreaterThanOrEqual(close.x + close.width); expect(top.x + top.width, `${w}: before the switch (5c2)`).toBeLessThanOrEqual(sw.x);
    expect(new Set(await page.locator('.np-s-go button').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)))).size, `${w}: one row (5c3)`).toBe(1);
    expect(await page.locator('.np-s-go').evaluate((e) => e.scrollWidth - e.clientWidth), `${w}: inside its column`).toBeLessThanOrEqual(1);
    expect(await named(), `${w}: names in the small dial`).toEqual([]);
  };
  for (const w of [1900, 1440, 1250, 1100, 1024]) await look(w);
  await look(1900); await shot(page, 'simple-station');
  // a song's cover over the station's logo: nothing of the logo round its corners (5c2). The cover here is plain black, the logo plain blue
  const corners = async (before: boolean) => {
    await page.evaluate((before) => { const c = document.querySelector('.np-s-cover')!; document.getElementById('t5c2')?.remove(); c.querySelector('.t5c2')?.remove();
      const st = document.createElement('style'); st.id = 't5c2'; st.textContent = '.np-s-cover .station-pic > * { opacity: 0 } .np-s-cover .station-pic { background: #00f !important }' + (before ? ' .np-s-cover .np-station { clip-path: none !important }' : ''); document.head.append(st);
      const o = document.createElement('span'); o.className = 'np-cover np-onair t5c2'; o.innerHTML = '<i style="position:absolute;inset:0;background:#000;border-radius:inherit"></i>'; c.append(o); }, before);
    await page.waitForTimeout(300); const b = await box(page, '.np-s-cover');
    const png = (await page.screenshot({ clip: { x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4 } })).toString('base64');
    return page.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0); const p = g.getImageData(0, 0, i.width, i.height).data; let n = 0; for (let k = 0; k < p.length; k += 4) if (p[k + 2] > p[k] + 45 && p[k + 2] > p[k + 1] + 45) n++; return n; }, png);
  };
  expect(await corners(true), 'without the repair it shows').toBeGreaterThan(10); await expect.poll(() => corners(false), { message: 'no logo round the cover', timeout: 8_000 }).toBe(0);   // (again when the station's next song drew the cover anew and took the test's black one with it: then all of it is blue)
  await page.evaluate(() => { document.getElementById('t5c2')?.remove(); document.querySelector('.t5c2')?.remove(); });
  const f = await box(page, '.np-s-face'), r = await box(page, '.np-s-rest'), q = await box(page, '.np-s-queue');
  await page.locator('.np-s-swap').click(); await page.waitForTimeout(500);
  const f2 = await box(page, '.np-s-face'), r2 = await box(page, '.np-s-rest'), q2 = await box(page, '.np-s-queue');
  expect(Math.abs(f2.width - f.width), 'the song as wide (5c4)').toBeLessThan(2); expect(Math.abs(r2.width - r.width)).toBeLessThan(2); expect(Math.abs(q2.width - q.width)).toBeLessThan(2);
  expect(f2.x, 'on the other side').toBeGreaterThan(r2.x + r2.width - 1);
  await page.evaluate(() => document.querySelectorAll('.np-s > *').forEach((e) => (e.scrollTop = 0))); await shot(page, 'simple-swapped');
  await page.locator('.np-s-swap').click();
});

test('a song: the volume, the Up next card, the label, the words in line with the cover', async ({ page }) => {
  await signIn(page); await live(page, '/artist/Echo%20Harbour');
  await page.locator('main a[href*="/album/"]', { hasText: 'Echo Album 2' }).first().click();
  const lb = page.locator('.tracks .track .s-lb').first(); await expect(lb).toBeVisible(); expect(await lb.evaluate((e) => getComputedStyle(e).backgroundColor), 'one box (5c6)').not.toBe('rgba(0, 0, 0, 0)'); await shot(page, 'rows');
  await page.locator('.tracks .track-main').first().click(); await page.locator('.player [aria-label="Open Now Playing"]').first().click();
  await expect(page.locator('.np .ls-names h2').first()).toBeVisible(); const full = view(page, 'Full'); if (await full.getAttribute('aria-pressed') !== 'true') await full.click();
  const repeat = page.locator('.np .ls-rep:visible').first(), mode = async (m: string) => { for (let i = 0; i < 3 && await repeat.getAttribute('aria-label') !== m; i++) { await repeat.click(); await page.waitForTimeout(400); } };
  await mode('Repeat one');   // (a test song lasts 3 s: it goes round, so the words stay)
  await page.locator('[role=tab]:has-text("Lyrics"):visible, button[aria-label="Lyrics"]:visible').first().click(); await expect(page.locator('#lyrics li').first()).toBeVisible();
  const line = () => page.evaluate(() => { const c = document.querySelector('.ls-stage .ls-cover')!.getBoundingClientRect(), l = document.querySelector('#lyrics .cur')?.getBoundingClientRect(); return l ? Math.abs((l.top + l.bottom) / 2 - (c.top + c.bottom) / 2) : 999; });
  for (const [w, h] of [[1900, 940], [1440, 900], [1280, 680]]) { await page.setViewportSize({ width: w, height: h }); await expect.poll(line, { message: `${w}: the line sung at the cover's middle (5d3)`, timeout: 12_000 }).toBeLessThan(14); if (w === 1900) await shot(page, 'lyrics'); }
  expect(await page.evaluate(() => { const p = document.querySelector('.ls-side .ls-panel')! as HTMLElement, c = document.querySelector('.ls-stage .ls-cover')! as HTMLElement, r = c.getBoundingClientRect(), t = p.getBoundingClientRect().top; const v = (k: string) => parseFloat(p.style.getPropertyValue(k)); return Math.max(Math.abs(v('--ly-b') - Math.min(p.clientHeight, r.bottom - t)), Math.abs(v('--ly-a') - Math.max(0, r.top - t))); }), 'the words end where the cover ends').toBeLessThan(8);
  await page.setViewportSize({ width: 1900, height: 940 });
  await mode('Repeat off'); await page.locator('.np [data-key=play]:visible').first().click(); await page.waitForTimeout(500);
  // (the longest name there is, put in the card by hand)
  const peek = page.locator('.ls-dock-next .ls-peek'); const h0 = (await peek.boundingBox())!.height;
  await peek.locator('b').evaluate((e) => { e.textContent = 'Music Sounds Better With You and a Great Deal More Besides, the Long Version'; }); await page.waitForTimeout(600);
  expect(Math.abs((await peek.boundingBox())!.height - h0), 'as tall with a long name (5c8)').toBeLessThan(1); await expect(peek.locator('b')).toHaveAttribute('data-roll', 'on');
  await expect.poll(() => peek.locator('b').evaluate((e) => e.scrollLeft), { timeout: 8000 }).toBeGreaterThan(5);
  const speaker = page.locator('.ls-dock .snd-speaker'); await speaker.hover(); await page.waitForTimeout(500); await shot(page, 'volume');
  const slide = await page.locator('.ls-dock .ls-volpill').evaluate((e) => getComputedStyle(e, '::before').backgroundColor); await speaker.click();
  const pop = page.locator('.ls-volpill-pop'); await expect(pop).toBeVisible(); expect(slide, 'the menus\' own ground (5c5)').toBe(await pop.evaluate((e) => getComputedStyle(e).backgroundColor));
});

/** How much of Play lies over the name's words. */
const onName = (page: Page) => page.evaluate(() => { const p = document.querySelector('header.fold-head .pb-play')!.getBoundingClientRect(), h = document.querySelector('header.fold-head h1')!, r = document.createRange(); r.selectNodeContents(h); return Math.max(0, ...[...r.getClientRects()].map((n) => Math.min(Math.min(n.right, p.right) - Math.max(n.left, p.left), Math.min(n.bottom, p.bottom) - Math.max(n.top, p.top)))); });

test.describe(() => { test.use({ serviceWorkers: 'block' });
test('a playlist: the cover does not lean, the name folds into the bar, the menu is whole', async ({ page }) => {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items as any[];
  const entry = (x: any) => ({ p: `${MOCK}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist, l: x.Album }), songs = items.filter((x) => /^s\d+$/.test(x.Id));
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: songs.slice(0, 9).map(entry), adminGuided: true, welcomed: true, playlists: [{ id: 'p1', n: '80s - 90s rally 🕺', m: Date.now(), jf: null, tracks: songs.slice(0, 40).map(entry) }, { id: 'p2', n: 'Other', m: Date.now(), jf: null, tracks: [] }] };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer', Id: 'ipodplayer' }) });
  // (WITHOUT=row or lean takes that one repair out of the page's script: the test must fail then)
  if (process.env.WITHOUT) await page.route(/\.js(\?|$)/, async (r) => { const a = await r.fetch(), was = await a.text(); const now = process.env.WITHOUT === 'row' ? was.replace('if (moved()) { measure(); return; }', '').replace('watch(p); paint();', 'paint();') : was.replace(/if \(el\?\.closest\("\.fold-head"\)[^\n]*/, ''); if (now !== was) console.log('taken out'); await r.fulfill({ response: a, body: now }); });
  await signIn(page); await live(page, '/playlist/p1'); await expect(page.locator('header.fold-head .pb-play')).toBeVisible(); await page.waitForTimeout(1000);
  const art = 'header.fold-head > :is(.pl-mosaic, .pl-cover)';
  for (const [x, y] of [[500, 200], [1500, 180], [330, 380]]) { await page.mouse.move(x, y); await page.mouse.move(x + 6, y + 4); await page.waitForTimeout(250);
    expect(await page.evaluate((q) => [...document.querySelectorAll(q)].every((e) => getComputedStyle(e).transform === 'none') && !document.querySelector('.mv-shine'), art), `flat under the mouse at ${x}, ${y} (5c9)`).toBe(true); }
  const play = await box(page, 'header.fold-head .pb-play'); await page.mouse.move(play.x + 20, play.y + 20); await page.mouse.move(play.x + 26, play.y + 24); await page.waitForTimeout(300);
  expect(await page.locator(art).first().evaluate((e) => getComputedStyle(e).transform), 'flat under Play').toBe('none'); await shot(page, 'playlist');
  const over = () => page.evaluate(() => { const h = document.querySelector('header.fold-head')!.getBoundingClientRect(), n = document.querySelector('header.fold-head h1')!.getBoundingClientRect(); return Math.round(n.bottom - h.bottom); });
  // a row of the header that goes away after it was measured moves the name: it must still end inside the bar
  await page.evaluate(() => { (document.querySelector('header.fold-head .pl-facts') as HTMLElement).style.setProperty('display', 'none', 'important'); }); await page.waitForTimeout(300);
  for (const y of [60, 130, 200, 260, 400]) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(150); expect(await over(), `the name inside the header at ${y}`).toBeLessThanOrEqual(0); if (y === 200) await shot(page, 'folding'); }
  // in the bar the name, Play and More stand on one line (the name hung under it, over the first song: 5c9)
  expect(await page.evaluate(() => { const mid = (q: string) => { const b = document.querySelector('header.fold-head ' + q)!.getBoundingClientRect(); return (b.top + b.bottom) / 2; }; const p = mid('.pb-play'); return Math.max(Math.abs(mid('h1') - p), Math.abs(mid('.pb-more > .pb-sq') - p)); }), 'name, Play and More on one line in the bar').toBeLessThan(4);
  for (let y = 0; y <= 300; y += 20) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(60); expect(await onName(page), `Play clear of the name at ${y}`).toBeLessThan(8); }
  for (const [w, h] of [[1900, 940], [1440, 760], [1280, 600], [390, 844], [320, 568]]) for (const y of [0, 500]) {
    await page.setViewportSize({ width: w, height: h }); await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(400);
    await page.locator('.pb-more > .pb-sq').click(); const menu = page.locator('.pb-menu:not(.m-ghost)'); await expect(menu).toBeVisible(); await page.waitForTimeout(450);
    const m = (await menu.boundingBox())!, foot = await page.evaluate(() => Math.min(innerHeight, ...['.player', '.rail'].map((q) => document.querySelector(q)?.getBoundingClientRect()).filter((r) => r && r.height && r.top > innerHeight / 2).map((r) => r!.top)));
    expect(m.y, `${w}x${h} at ${y}: on the screen`).toBeGreaterThanOrEqual(0); expect(m.y + m.height, `${w}x${h} at ${y}: above the player (5d0)`).toBeLessThanOrEqual(foot);
    if (h >= 760) { expect(await menu.evaluate((e) => e.scrollHeight - e.clientHeight), `${w}x${h} at ${y}: whole`).toBeLessThanOrEqual(1); }
    if (w === 1900 && !y || w === 390 && !y) await shot(page, `menu-${w}`);
    await page.keyboard.press('Escape'); await expect(menu).toHaveCount(0);
  }
});
});
