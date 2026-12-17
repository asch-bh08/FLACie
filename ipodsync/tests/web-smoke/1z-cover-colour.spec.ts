import { test, expect, Page } from '@playwright/test';

// The buttons, seek bar and highlights wear the colour of the cover playing. They have to be the cover's own main colour: a black and
// green cover once got orange buttons (owner, 1 Nov), because a dark cover fell back to FLACie's default orange, and a small bright
// speck could outweigh the colour the cover is mostly made of. Reds either side of 0° also averaged into cyan.

type Region = [x: number, y: number, w: number, h: number, colour: string];

// draws a 48x48 cover from regions, runs the page's own colour picker on it, and returns the accent as hue/saturation/lightness
async function accentOf(page: Page, regions: Region[]) {
  return page.evaluate(async (regions) => {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const g = c.getContext('2d')!;
    for (const [x, y, w, h, col] of regions) { g.fillStyle = col; g.fillRect(x, y, w, h); }
    const el = document.createElement('div'); document.body.appendChild(el);
    (window as any).flacie.npAccent(el, c.toDataURL('image/png'));
    for (let i = 0; i < 50 && !el.dataset.accent; i++) await new Promise((r) => setTimeout(r, 50));
    const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(el.style.getPropertyValue('--np-accent'))!;
    const [h, s, l] = (window as any).flacie.hsl(+m[1], +m[2], +m[3]);
    const out = { h, s, l, from: el.dataset.accent }; el.remove(); return out;
  }, regions);
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
}

test.beforeEach(async ({ page }) => { await page.goto('/login'); await page.waitForFunction(() => !!(window as any).flacie?.npAccent); });

test('a black and green cover gets green, not orange, even with a small orange speck', async ({ page }) => {
  const a = await accentOf(page, [[0, 0, 48, 48, '#050505'], [0, 30, 48, 14, 'rgb(40, 150, 70)'], [2, 2, 4, 4, 'rgb(255, 120, 0)']]);
  expect(a.from).toBe('cover');
  expect(a.h).toBeGreaterThan(90); expect(a.h).toBeLessThan(170);
});

test('a dark cover still gives its own colour, not the default', async ({ page }) => {
  const a = await accentOf(page, [[0, 0, 48, 48, '#000000'], [0, 24, 48, 24, 'rgb(12, 62, 32)']]);
  expect(a.from).toBe('cover');
  expect(a.h).toBeGreaterThan(90); expect(a.h).toBeLessThan(170);
});

test('a very dark green cover is still green (it used to give up and keep the last song\'s colour)', async ({ page }) => {
  const a = await accentOf(page, [[0, 0, 48, 48, '#020202'], [0, 20, 48, 28, 'rgb(8, 42, 20)']]);
  expect(a.from).toBe('cover');
  expect(a.h).toBeGreaterThan(90); expect(a.h).toBeLessThan(170);
});

test('reds either side of 0° stay red', async ({ page }) => {
  const a = await accentOf(page, [[0, 0, 24, 48, 'rgb(220, 20, 45)'], [24, 0, 24, 48, 'rgb(220, 45, 20)']]);
  expect(Math.min(a.h, 360 - a.h)).toBeLessThan(20);
});

test('a black and white cover gets a plain neutral, not an invented colour', async ({ page }) => {
  const a = await accentOf(page, [[0, 0, 48, 48, '#111111'], [0, 0, 48, 20, '#e8e8e8'], [10, 30, 20, 10, '#777777']]);
  expect(a.from).toBe('cover');
  expect(a.s).toBeLessThan(0.15);
});

test('the colour most of the cover is wins over a brighter one in a corner', async ({ page }) => {
  // mostly a calm blue, a vivid yellow corner
  const a = await accentOf(page, [[0, 0, 48, 48, 'rgb(50, 80, 160)'], [40, 40, 8, 8, 'rgb(255, 230, 0)']]);
  expect(a.h).toBeGreaterThan(200); expect(a.h).toBeLessThan(240);
});

// One song = one accent everywhere (owner, 11 Dec 13:35: "why is the seek bar and buttons orange and then a different colour in Now Playing").
// The bar read the cover while it was still being fetched, got an error, wore the orange default and never looked again; Now Playing, opened
// later, read it fine. Every place that shows a cover's colours must end up with the same ones, and an error never paints orange over them.
const png = (page: Page, colour: string) => page.evaluate((colour) => {
  const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, 24, 24);
  return c.toDataURL('image/png').split(',')[1];
}, colour);
const accentNow = (page: Page, sel: string) => page.evaluate((sel) => { const el = document.querySelector(sel) as HTMLElement; return { a: el.style.getPropertyValue('--np-accent'), from: el.dataset.accent }; }, sel);

test('a cover that fails at first is read again, and every element showing it ends with the same colours', async ({ page }) => {
  const blue = Buffer.from(await png(page, 'rgb(40, 90, 200)'), 'base64');
  let calls = 0;
  await page.route('**/accent-test/flaky.png', (r) => { calls++; return calls === 1 ? r.fulfill({ status: 503, body: '' }) : r.fulfill({ status: 200, contentType: 'image/png', body: blue }); });
  await page.evaluate(() => { for (const id of ['bar', 'np']) { const d = document.createElement('div'); d.id = 'acc-' + id; document.body.appendChild(d); } });
  await page.evaluate(() => (window as any).flacie.npAccent(document.getElementById('acc-bar'), '/accent-test/flaky.png'));
  await page.waitForTimeout(300);
  // the failed read never paints the orange default
  expect((await accentNow(page, '#acc-bar')).a).not.toBe('rgb(232, 119, 79)');
  await page.evaluate(() => (window as any).flacie.npAccent(document.getElementById('acc-np'), '/accent-test/flaky.png'));
  await expect.poll(async () => (await accentNow(page, '#acc-bar')).from, { timeout: 8000 }).toBe('cover');
  const bar = await accentNow(page, '#acc-bar'), np = await accentNow(page, '#acc-np');
  expect(np.from).toBe('cover');
  expect(bar.a).toBe(np.a);
});

test('a slow earlier cover never paints over the song playing now', async ({ page }) => {
  const red = Buffer.from(await png(page, 'rgb(210, 30, 40)'), 'base64'), green = Buffer.from(await png(page, 'rgb(30, 170, 70)'), 'base64');
  await page.route('**/accent-test/old.png', async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.fulfill({ status: 200, contentType: 'image/png', body: red }); });
  await page.route('**/accent-test/new.png', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: green }));
  await page.evaluate(() => { const d = document.createElement('div'); d.id = 'acc-x'; document.body.appendChild(d); const f = (window as any).flacie; f.npAccent(d, '/accent-test/old.png'); f.npAccent(d, '/accent-test/new.png'); });
  await page.waitForTimeout(2000);
  const now = await accentNow(page, "#acc-x");
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(now.a)!;
  const [h] = await page.evaluate((c) => (window as any).flacie.hsl(c[0], c[1], c[2]), [+m[1], +m[2], +m[3]]);
  expect(h).toBeGreaterThan(90); expect(h).toBeLessThan(170);
});

// "the colour is green for pass out but like 0.1 is green" (owner, 15 Dec): Play was the cover's red while the page and its menus took its speck of green
test('a small second colour never colours the page or the menus; a big one still does', async ({ page }) => {
  const hue = (regions: Region[]) => page.evaluate(async (regions) => {
    const c = document.createElement('canvas'); c.width = c.height = 48;
    const g = c.getContext('2d')!;
    for (const [x, y, w, h, col] of regions) { g.fillStyle = col; g.fillRect(x, y, w, h); }
    const el = document.createElement('div'); document.body.appendChild(el);
    (window as any).flacie.npAccent(el, c.toDataURL('image/png'));
    for (let i = 0; i < 50 && !el.dataset.accent; i++) await new Promise((r) => setTimeout(r, 50));
    const of = (v: string) => { const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(el.style.getPropertyValue(v))!; return (window as any).flacie.hsl(+m[1], +m[2], +m[3])[0]; };
    const out = { ground: of('--ground'), tone: of('--tone'), second: of('--np-accent-2') }; el.remove(); return out;
  }, regions);
  const red = (h: number) => Math.min(h, 360 - h);
  const small = await hue([[0, 0, 48, 48, 'rgb(200, 30, 30)'], [0, 0, 48, 10, 'rgb(20, 200, 60)']]);
  expect(red(small.ground)).toBeLessThan(25); expect(red(small.tone)).toBeLessThan(25);
  expect(small.second).toBeGreaterThan(90);   // the glow keeps it
  const half = await hue([[0, 0, 48, 48, 'rgb(200, 30, 30)'], [0, 0, 48, 18, 'rgb(20, 200, 60)']]);
  expect(half.ground).toBeGreaterThan(90); expect(half.ground).toBeLessThan(170);
});

test("a song's menu wears that song's own cover, not the playing song's", async ({ page }) => {
  await signIn(page);
  await page.goto('/songs');
  await page.getByRole('button', { name: /^More for / }).first().click();
  const menu = page.locator('.song-sheet');
  await expect(menu).toBeVisible();
  await expect.poll(() => menu.evaluate((e: any) => e._accUrl ?? '')).toMatch(/^\/art\//);
});
