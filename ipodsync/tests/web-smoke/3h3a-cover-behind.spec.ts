import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3h3a (22 Dec): on a computer the cover itself is behind Now Playing, as on a phone: seen, fading into the page, and never in the way of the words.
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">${body}</svg>`;
const WHITE = svg('<rect width="600" height="600" fill="#fff"/>');
const HALVES = svg('<rect width="300" height="600" fill="#d8402c"/><rect x="300" width="300" height="600" fill="#2c62d8"/>');

/** Now Playing with every cover replaced by [cover] (none: every cover fails to load). */
async function nowPlaying(page: Page, cover: string | null) {
  await page.route(/\/art\//, (r) => cover ? r.fulfill({ contentType: 'image/svg+xml', body: cover }) : r.abort());
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track-main').first().click();
  await page.locator('.player .bar-text').click();
  await expect(page.locator('.np .ls-names h2')).toBeVisible();
  await page.waitForTimeout(1500);
}
/** The colours at these points (a share of the window's width and height) of the background alone: Now Playing's own things are hidden. */
async function behind(page: Page, at: [number, number][]) {
  const s = await page.addStyleTag({ content: '.np > :not(.ls-fields), .ls-aura, .np-field { visibility: hidden !important; } .np > :not(.ls-fields) * { visibility: hidden !important; }' });
  await page.waitForTimeout(300);
  const shot = (await page.screenshot()).toString('base64');
  await s.evaluate((e) => (e as Element).remove());
  return page.evaluate(async ({ shot, at }) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + shot; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
    return at.map(([x, y]) => [...g.getImageData(Math.round(x * (i.width - 1)), Math.round(y * (i.height - 1)), 1, 1).data].slice(0, 3));
  }, { shot, at });
}

test('the picture is seen behind the player, its left and right as on the cover', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await nowPlaying(page, HALVES);
  const [l, r] = await behind(page, [[.2, .2], [.8, .2]]);
  expect(l[0], `left ${l}`).toBeGreaterThan(l[2] + 30);
  expect(r[2], `right ${r}`).toBeGreaterThan(r[0] + 20);
});

test('a white cover leaves every word readable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await nowPlaying(page, WHITE);
  const words = await page.evaluate(() => ['.ls-where', '.ls-names h2', '.ls-side li small', '.ls-side li + li small'].flatMap((s) => {
    const e = [...document.querySelectorAll<HTMLElement>('.np ' + s)].find((x) => x.offsetParent && x.textContent!.trim()); if (!e) return [];
    const b = e.getBoundingClientRect(); return [{ s, c: getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number), at: [(b.x + b.width / 2) / innerWidth, (b.y + b.height / 2) / innerHeight] as [number, number] }];
  }));
  expect(words.length).toBeGreaterThanOrEqual(3);
  const bg = await behind(page, words.map((w) => w.at));
  const lum = (c: number[]) => { const [r, g, b] = c.map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  words.forEach((w, i) => { const a = w.c[3] ?? 1, t = lum(bg[i].map((v, k) => w.c[k] * a + v * (1 - a))), u = lum(bg[i]); expect((t + .05) / (u + .05), `${w.s} on ${bg[i]}`).toBeGreaterThanOrEqual(4.5); });
});

test('no picture to show: the page keeps its own colours; the setting off: no picture', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await nowPlaying(page, null);
  const ground = await page.locator('.np').evaluate((e) => getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.slice(0, 3).map(Number));
  for (const c of await behind(page, [[.25, .2], [.25, .5]])) c.forEach((v, k) => expect(v, `${c} on ${ground}`).toBeLessThanOrEqual(ground[k] + 12));   // the page's own colour, only shaded
  await page.evaluate(() => document.documentElement.classList.add('pref-noartbg'));
  await expect(page.locator('.np .ls-fields > .ls-wash')).toBeHidden();
});

for (const [w, h] of [[844, 390], [1920, 1080]]) test(`${w} x ${h}: the picture reaches every edge, nothing scrolls`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await nowPlaying(page, HALVES);
  const b = (await page.locator('.np .ls-fields > .ls-wash').boundingBox())!;
  expect([b.x, b.y, b.width, b.height].map(Math.round)).toEqual([0, 0, w, h]);
  const edge = await behind(page, [[0, 0.1], [1, 0.1]]);
  for (const c of edge) expect(Math.max(...c), `${c}`).toBeGreaterThan(15);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('drawing it costs nothing: as many frames as without it', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await nowPlaying(page, HALVES);
  const median = () => page.evaluate(() => new Promise<number>((ok) => { const t: number[] = []; let last = performance.now(); const f = (n: number) => { t.push(n - last); last = n; if (t.length < 90) requestAnimationFrame(f); else ok(t.sort((a, b) => a - b)[45]); }; requestAnimationFrame(f); }));
  const on = await median();
  await page.addStyleTag({ content: '.ls-fields > .ls-wash { display: none !important; }' }); await page.waitForTimeout(300);
  const off = await median();
  console.log(`frame ms with ${on.toFixed(1)}, without ${off.toFixed(1)}`);
  expect(on).toBeLessThanOrEqual(off * 1.35 + 4);
});

test('a phone on its side: the cover has a real size beside the title, and its words stay clear of it', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await nowPlaying(page, HALVES);
  const box = (s: string) => page.locator('.np ' + s).first().boundingBox().then((b) => b!);
  const [cover, title, times, dock] = [await box('.ls-cover'), await box('.ls-names h2'), await box('.ls-times'), await box('.ls-play')];
  expect(cover.width).toBeGreaterThanOrEqual(100);
  for (const b of [title, times]) { expect(b.x).toBeGreaterThanOrEqual(cover.x + cover.width); expect(b.y + b.height).toBeLessThanOrEqual(dock.y); }
});

test('the page buttons stay where they are from one page to the next', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await nowPlaying(page, HALVES);
  const tabs = page.locator('.np .ls-seg-f [role=tab]'), at: number[] = [];
  for (let i = 0; i < 4; i++) { await tabs.nth(i).click(); await page.waitForTimeout(700); await page.mouse.move(700, 5); await page.waitForTimeout(400); at.push(Math.round((await tabs.first().boundingBox())!.x)); }
  expect(new Set(at).size, `${at}`).toBe(1);
});
