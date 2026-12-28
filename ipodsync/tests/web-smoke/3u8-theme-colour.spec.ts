import { test, expect, Page } from '@playwright/test';

// The theme colour (3u8, pick B, 22 Dec): a page with a cover wears that cover's colour with a glow at the top, plain pages wear the song's, the bar
// keeps the song's.

const art = (h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><rect width="60" height="60" fill="hsl(${h},65%,42%)"/></svg>`;
// a bit of every colour: none of them leads
const every = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240">${Array.from({ length: 24 }, (_, i) => `<rect x="${i * 10}" width="10" height="240" fill="hsl(${i * 15 + 7},65%,42%)"/>`).join('')}</svg>`;
const read = (page: Page) => page.evaluate(() => {
  const g = (e: Element | null, v: string) => (e ? getComputedStyle(e).getPropertyValue(v).trim() : '');
  const r = document.documentElement;
  return { accent: g(r, '--accent'), bar: g(document.querySelector('.player'), '--np-accent'), song: g(r, '--song-accent'), glow: g(r, '--glow'), light: getComputedStyle(document.querySelector('.app')!, '::before').backgroundImage, bg: g(r, '--bg') };
});

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => { const op = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { this.loop = true; return op.call(this); }; });
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.route('**/__hue/**', (r) => {
    const h = new URL(r.request().url()).pathname.split('/').pop()!;
    if (h === 'gone') return r.abort();
    r.fulfill({ contentType: 'image/svg+xml', body: h === 'grey' ? art(0).replace('65%', '0%') : h === 'every' ? every : art(Number(h)) });
  });
  await page.goto('/songs'); await page.waitForTimeout(1200);
  await page.locator('.track-main').first().click();
  await expect(page.locator('.player')).toBeVisible({ timeout: 15_000 });
});

// the song's colour is set as the app does it, from a cover of a known hue
const song = (page: Page, h: number | string) => page.evaluate((h) => { const f = (window as any).flacie, u = '/__hue/' + h; f.npAccent(document.querySelector('.player'), u); f.appAccent(u); }, h);
const head = (page: Page, h: number | string) => page.evaluate((h) => (window as any).flacie.npAccent(document.querySelector('main.content .detail-head'), '/__hue/' + h), h);
const go = async (page: Page, to: string) => { await page.evaluate((t) => (window as any).Blazor.navigateTo(t), to); };

test('an album wears its own colour, the bar keeps the song\'s, and Settings goes back to the song\'s', async ({ page }) => {
  await go(page, '/artist/Hires%20Lab'); await expect(page.locator('main.content .detail-head')).toBeVisible(); await page.waitForTimeout(1500);
  await song(page, 45); await head(page, 210);
  await expect.poll(async () => { const c = await read(page); return c.accent !== '' && c.accent !== c.bar && c.bar === c.song; }).toBe(true);
  const album = await read(page);
  const [r, , b] = album.accent.match(/\d+/g)!.map(Number); expect(b).toBeGreaterThan(r + 40);         // blue
  const [r2, , b2] = album.bar.match(/\d+/g)!.map(Number); expect(r2).toBeGreaterThan(b2 + 40);        // gold
  expect(album.glow).toMatch(/^rgba\(/); expect(album.light).toContain('radial-gradient');
  expect(album.bg).toBe('#101416');   // the ground itself stays the plain dark
  await go(page, '/settings');
  await expect.poll(async () => (await read(page)).accent).toBe(album.song);
  expect((await read(page)).bar).toBe(album.song);
});

test("the bar is the song's on every album, however close the album's colour is (4w3)", async ({ page }) => {
  await go(page, '/artist/Hires%20Lab'); await expect(page.locator('main.content .detail-head')).toBeVisible(); await page.waitForTimeout(1500);
  const look = () => page.evaluate(() => { const c = getComputedStyle(document.querySelector('.player')!); return ['--np-accent', '--tone', '--ground'].map((v) => c.getPropertyValue(v).trim()).join(); });
  await song(page, 210); await head(page, 45); await expect.poll(async () => { const c = await read(page); return c.accent !== c.bar; }).toBe(true);
  const own = await look(), first = await accent(page);
  for (const h of [222, 205, 262]) { await head(page, h); await expect.poll(() => accent(page)).not.toBe(first); await page.waitForTimeout(300); expect(await look(), `beside an album of hue ${h}`).toBe(own); expect((await read(page)).accent).not.toBe((await read(page)).bar); }
});

// 4w3 (28 Dec): a song that lands leaves its row without a key; the page was told of it as nothing at all, and stopped
test('a song that lands is no longer told to the page as a row to look up', async ({ page }) => {
  const told = await page.evaluate(async () => {
    const ul = document.createElement('ul'); ul.style.cssText = 'position:fixed;top:80px;left:300px;z-index:99';
    ul.innerHTML = ['a', 'b', 'c'].map((k) => `<li data-ahead="t-1" data-ahead-key="${k}">${k}</li>`).join(''); document.body.append(ul);
    const all: (string | null | undefined)[][] = []; (window as any).flacie.aheadWatch('t-1', { invokeMethodAsync: (_: string, keys: any[]) => { all.push(keys); return Promise.resolve(); } });
    const wait = (n: number) => new Promise((r) => setTimeout(r, n)); await wait(500);
    const li = ul.children[1]; li.removeAttribute('data-ahead'); li.removeAttribute('data-ahead-key'); await wait(500);
    (window as any).flacie.aheadStop('t-1'); ul.remove(); return JSON.parse(JSON.stringify(all));
  });
  expect(told[0]).toEqual(['a', 'b', 'c']); expect(told.at(-1)).toEqual(['a', 'c']);
});

test('every colour weighs the same: yellow and blue are equally light', async ({ page }) => {
  await go(page, '/settings');
  const lum = async (h: number) => { await song(page, h); await page.waitForTimeout(300); const c = (await read(page)).song.match(/\d+/g)!.map((x) => { const v = Number(x) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
  const all: number[] = []; for (const h of [0, 50, 120, 210, 260, 310]) all.push(await lum(h));
  expect(Math.min(...all)).toBeGreaterThan(.38); expect(Math.max(...all)).toBeLessThan(.62);
});

// what a page's own buttons wear
const buttons = (page: Page) => page.evaluate(() => { const e = document.querySelector('main.content .detail-head')!; const p = document.createElement('i'); p.style.color = 'var(--np-accent)'; e.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
const artist = async (page: Page) => { await go(page, '/artist/Hires%20Lab'); await expect(page.locator('main.content .detail-head')).toBeVisible(); await page.waitForTimeout(1500); };
const accent = (page: Page) => read(page).then((c) => c.accent);

test("a cover with every colour has none to wear: the page and its buttons wear the song's (3u9)", async ({ page }) => {
  await artist(page); await song(page, 45); await head(page, 210); await expect.poll(async () => (await read(page)).accent === (await read(page)).song).toBe(false);
  await head(page, 'every');
  await expect.poll(async () => { const c = await read(page); return c.accent === c.song; }).toBe(true);
  expect(await buttons(page)).toBe(await accent(page));
});

test("a grey cover's page is grey, not the playing song's colour (4w3)", async ({ page }) => {
  const grey = (c: string) => { const m = c.match(/\d+/g)!.map(Number); return Math.max(...m) - Math.min(...m) < 4; };
  await artist(page); await song(page, 45); await head(page, 210); await expect.poll(async () => { const c = await read(page); return c.accent !== c.song; }).toBe(true);
  await head(page, 'grey'); await expect.poll(async () => grey(await accent(page))).toBe(true);
  expect(grey(await buttons(page))).toBe(true); expect(grey((await read(page)).bar)).toBe(false);
});

test("a grey song: Home as it is, a plain page the cover seen last, and the bar stays grey (3u9)", async ({ page }) => {
  await artist(page); await song(page, 'grey'); await head(page, 210);
  const grey = (c: string) => { const m = c.match(/\d+/g)!.map(Number); return Math.max(...m) - Math.min(...m) < 4; };
  await expect.poll(async () => grey(await accent(page))).toBe(false);
  const album = await accent(page);
  await go(page, '/settings'); await page.waitForTimeout(2000);
  const plain = await read(page); expect(plain.accent).toBe(album); expect(grey(plain.bar)).toBe(true); expect(grey(plain.song)).toBe(true);
  await go(page, '/'); await expect.poll(async () => grey(await accent(page))).toBe(true);
  await go(page, '/settings'); await expect.poll(() => accent(page)).toBe(album);
});

test("a cover that never comes leaves the song's colour; the page's menu wears the page's", async ({ page }) => {
  await artist(page); await song(page, 45); await head(page, 'gone'); await page.waitForTimeout(800);
  await head(page, 210); await expect.poll(async () => { const c = await read(page); return c.accent !== c.song; }).toBe(true);
  const own = await accent(page);
  await page.locator('main.content .detail-head .pb-more > button').click();
  const menu = page.locator('.pb-menu'); await expect(menu).toBeVisible();
  expect(await menu.evaluate((e) => getComputedStyle(e).getPropertyValue('--accent').trim())).toBe(own);
  const [r, , b] = (await menu.evaluate((e) => { const c = document.createElement('canvas').getContext('2d')!; c.fillStyle = getComputedStyle(e).backgroundColor; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; }));
  expect(b, 'the menu is a dark blue on a blue page').toBeGreaterThan(r + 10); expect(b).toBeLessThan(90);
  await page.keyboard.press('Escape'); await go(page, '/settings');
  await expect.poll(async () => { const c = await read(page); return c.accent === c.song; }).toBe(true);
});
