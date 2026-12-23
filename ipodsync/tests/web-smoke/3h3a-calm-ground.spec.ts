import { test, expect, Page } from '@playwright/test';
import { signIn } from './sharp-helpers';

// 3h3a (23 Dec): behind Now Playing nothing moves but on the Lyrics page. Every other page stands still on the cover's own colour, soft and dim.
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">${body}</svg>`;
const RED = svg('<rect width="600" height="600" fill="#d8402c"/>'), WHITE = svg('<rect width="600" height="600" fill="#fff"/>');

async function nowPlaying(page: Page, w: number, h: number, cover = RED) {
  await page.setViewportSize({ width: w, height: h });
  await page.addInitScript(() => { try { localStorage.setItem('flacie.playerTips', '3'); } catch { } });
  await page.route(/\/art\//, (r) => r.fulfill({ contentType: 'image/svg+xml', body: cover }));
  await signIn(page);
  await page.goto('/songs');
  await page.locator('.track-main').first().click();
  await page.locator('.player .bar-text').click();
  await expect(page.locator('.np .ls-names h2')).toBeVisible();
  await expect.poll(() => page.locator('.np').getAttribute('data-accent')).toBe('cover');
  await page.waitForTimeout(1800);   // (the colours fade in, 1.2 s)
}
/** What runs behind the page: the glows' animations that are not paused. */
const moving = (page: Page) => page.locator('.np').evaluate((e) => e.getAnimations({ subtree: true })
  .filter((a) => a.playState === 'running' && (a.effect as KeyframeEffect).target?.closest('.ls-fields, .ls-aura, .ls-wash')).length);
/** The colours at these points (a share of the window) of the background alone. */
async function behind(page: Page, at: [number, number][]) {
  const s = await page.addStyleTag({ content: '.np > :not(.ls-fields), .np > :not(.ls-fields) * { visibility: hidden !important; }' });
  await page.waitForTimeout(500);
  const shot = (await page.screenshot()).toString('base64');
  await s.evaluate((e) => (e as Element).remove());
  return page.evaluate(async ({ shot, at }) => {
    const i = new Image(); i.src = 'data:image/png;base64,' + shot; await i.decode();
    const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d')!; g.drawImage(i, 0, 0);
    return at.map(([x, y]) => [...g.getImageData(Math.round(x * (i.width - 1)), Math.round(y * (i.height - 1)), 1, 1).data].slice(0, 3));
  }, { shot, at });
}
const tab = (page: Page, name: string) => page.locator('.np').getByRole('tab', { name, exact: true }).first().click();
const lum = (c: number[]) => { const [r, g, b] = c.map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };

test('computer: only Lyrics moves; the other pages have no glows at all, and the Visualisers\' stand still', async ({ page }) => {
  await nowPlaying(page, 1366, 768);
  const fields = page.locator('.np > .ls-fields');
  for (const name of ['Up next', 'Info']) { await tab(page, name); await expect(fields, name).toBeHidden(); expect(await moving(page), name).toBe(0); }
  await tab(page, 'Lyrics'); await expect(fields).toBeVisible(); await expect.poll(() => moving(page)).toBeGreaterThan(0);
  await tab(page, 'Visualisers'); await expect(fields).toBeVisible();
  // (the glows are in sight already from Lyrics, so being visible does not say the page has changed: they were read a moment too early on a busy machine, 23 Dec)
  await expect.poll(() => fields.locator('.ls-aura i').evaluateAll((l) => l.map((i) => getComputedStyle(i).animationPlayState))).toEqual(Array(6).fill('paused'));
  await tab(page, 'Up next'); await expect(fields).toBeHidden(); expect(await moving(page)).toBe(0);
});

test('phone: no picture and no glows behind the cover\'s page; the lyrics sheet moves, and stops when it is closed', async ({ page }) => {
  await nowPlaying(page, 390, 844);
  await expect(page.locator('.np .ls-hero')).toHaveCount(0);
  expect(await moving(page)).toBe(0);
  await page.locator('.np').getByRole('button', { name: /^Lyrics/ }).first().click();
  await expect(page.locator('.np')).toHaveClass(/panel-open/); await expect.poll(() => moving(page)).toBeGreaterThan(0);
  await page.locator('.np .ls-side-cover').click();
  await expect(page.locator('.np')).not.toHaveClass(/panel-open/); await expect.poll(() => moving(page)).toBe(0);
});

for (const [w, h] of [[390, 844], [1366, 768], [1920, 1080]]) test(`${w} x ${h}: the cover's colour, dim, the same from side to side and at any moment`, async ({ page }) => {
  await nowPlaying(page, w, h);
  if (w > 760) await tab(page, 'Up next');
  await page.waitForTimeout(1300);
  const at: [number, number][] = [[.02, .03], [.5, .03], [.98, .03], [.5, .5], [.5, .97]], first = await behind(page, at);
  const [l, m, r, mid, foot] = first;
  expect(m[0], `red cover: ${m}`).toBeGreaterThan(m[2] + 8);
  for (const c of first) expect(Math.max(...c), `${c}`).toBeLessThan(125);
  for (const c of [l, r]) c.forEach((v, k) => expect(Math.abs(v - m[k]), `${c} beside ${m}`).toBeLessThanOrEqual(3));
  expect(lum(m)).toBeGreaterThanOrEqual(lum(mid)); expect(lum(mid)).toBeGreaterThanOrEqual(lum(foot));
  await page.waitForTimeout(1500);
  expect(await behind(page, at)).toEqual(first);
});

test('a white cover leaves every word readable', async ({ page }) => {
  await nowPlaying(page, 1366, 768, WHITE);
  await tab(page, 'Up next'); await page.waitForTimeout(1300);
  const words = await page.evaluate(() => ['.ls-where', '.ls-names h2', '.ls-side li small', '.ls-side li + li small'].flatMap((s) => {
    const e = [...document.querySelectorAll<HTMLElement>('.np ' + s)].find((x) => x.offsetParent && x.textContent!.trim()); if (!e) return [];
    const b = e.getBoundingClientRect(); return [{ s, c: getComputedStyle(e).color.match(/[\d.]+/g)!.map(Number), at: [(b.x + b.width / 2) / innerWidth, (b.y + b.height / 2) / innerHeight] as [number, number] }];
  }));
  expect(words.length).toBeGreaterThanOrEqual(3);
  const bg = await behind(page, words.map((w) => w.at));
  words.forEach((w, i) => { const a = w.c[3] ?? 1, t = lum(bg[i].map((v, k) => w.c[k] * a + v * (1 - a))), u = lum(bg[i]); expect((t + .05) / (u + .05), `${w.s} on ${bg[i]}`).toBeGreaterThanOrEqual(4.5); });
});

test('"Cover colours in the player" off: one plain colour on every page, the lyrics\' too', async ({ page }) => {
  await nowPlaying(page, 1366, 768);
  await page.evaluate(() => document.documentElement.classList.add('pref-noartbg'));
  for (const name of ['Up next', 'Lyrics']) {
    await tab(page, name); await page.waitForTimeout(1400);
    expect(await moving(page), name).toBe(0);
    const [a, ...rest] = await behind(page, [[.5, .03], [.1, .5], [.9, .9]]); for (const c of rest) expect(c, name).toEqual(a);
  }
});

test('a phone on its side: the cover has a real size beside the title, and its words stay clear of it', async ({ page }) => {
  await nowPlaying(page, 844, 390);
  const box = (s: string) => page.locator('.np ' + s).first().boundingBox().then((b) => b!);
  const [cover, title, times, dock] = [await box('.ls-cover'), await box('.ls-names h2'), await box('.ls-times'), await box('.ls-play')];
  expect(cover.width).toBeGreaterThanOrEqual(100);
  for (const b of [title, times]) { expect(b.x).toBeGreaterThanOrEqual(cover.x + cover.width); expect(b.y + b.height).toBeLessThanOrEqual(dock.y); }
});

test('the page buttons stay where they are from one page to the next', async ({ page }) => {
  await nowPlaying(page, 1440, 900);
  const tabs = page.locator('.np .ls-seg-f [role=tab]'), at: number[] = [];
  for (let i = 0; i < 4; i++) { await tabs.nth(i).click(); await page.waitForTimeout(700); await page.mouse.move(700, 5); await page.waitForTimeout(400); at.push(Math.round((await tabs.first().boundingBox())!.x)); }
  expect(new Set(at).size, `${at}`).toBe(1);
});
