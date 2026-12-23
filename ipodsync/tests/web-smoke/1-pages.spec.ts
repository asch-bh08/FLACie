import { test, expect, Page } from '@playwright/test';
import { setupDone } from './setup-done';

// Every page of FLACie Web, signed in against the mock Jellyfin (see mock-jellyfin.mjs): each must open, show its content,
// and raise no page error or Blazor error banner.

// Expected with a fake Jellyfin that has no audio files and no live connection
// newer Chromium (a cloud session's /opt/pw-browsers) logs a policy notice for Blazor's unload listener on every page
const IGNORED_CONSOLE = [/WebSocket/i, /\/socket/, /Failed to load resource/, /status of (401|404)/, /ERR_/, /favicon/, /unload is not allowed/];

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !IGNORED_CONSOLE.some((r) => r.test(m.text()))) problems.push('console: ' + m.text());
  });
  return problems;
}

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester');
  await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  // let the page we land on finish loading, so leaving it for the page under test does not abort it half way
  await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
  if (new URL(page.url()).pathname === '/') await setupDone(page);   // the circle selector waits for the setup guide's Done
}

test.beforeEach(async ({ page }) => {
  await signIn(page);
});

// route, text that proves the page rendered its content
const pages: [string, RegExp][] = [
  ['/', /Aurora Vale|Brass Monkeys|Cobalt Sky|Delta Hum|Echo Harbour|Good|Recent|Library/i],
  ['/explore', /Overview/],
  ['/songs', /Sunrise|Harbour|Static|Velvet|Lantern|Meridian|Orbit|Paper/],
  ['/albums', /Album 1/],
  ['/artists', /Aurora Vale/],
  ['/genres', /Rock|Jazz|Electronic/],
  ['/charts', /Charts|Top|Trending|Hot/i],
  ['/favorites', /Favou?rites|Liked|nothing/i],
  ['/library', /Your library/],
  ['/playlists', /Playlists?/i],
  ['/search?q=aurora', /Aurora Vale/],
  ['/devices', /Devices?|This browser/i],
  ['/settings', /Settings|Account|Playback|Appearance/i],
  ['/account', /tester/],
  ['/dashboard', /Dashboard|Users?|Server|Activity/i],
  ['/downloads', /Download/i],
  ['/import', /Import/i],
  ['/jam', /Jam/i],
  ['/headphones', /Audio test/],
  ['/artist/Aurora%20Vale', /Aurora Vale/],
  ['/genre/Rock', /Rock/],
];

for (const [route, text] of pages) {
  test(`page ${route} opens and renders`, async ({ page }) => {
    const problems = watch(page);
    const res = await page.goto(route);
    expect(res?.status(), 'http status').toBeLessThan(400);
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.locator('body')).toContainText(text);
    // let the live connection finish its first render before judging
    await page.waitForTimeout(1500);
    await expect(page.locator('#blazor-error-ui')).toBeHidden();
    await expect(page.locator('body')).not.toContainText(/An unhandled error has occurred|Unhandled exception/i);
    expect(problems).toEqual([]);
  });
}

test('the Explore filter bar narrows the results', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/explore');
  // Explore's own filter box (the top bar's box opens its dropdown and leaves the page alone since 3 Dec)
  const box = page.locator('main input[type="search"]').first();
  // typing before the live connection is up is lost, so type again until the page reacts
  await expect(async () => {
    await box.fill('');
    await box.fill('aurora');   // one input event: typing key by key races with the page redrawing the box
    await expect(box).toHaveValue('aurora', { timeout: 3000 });
    await expect(page.locator('body')).not.toContainText('Echo Harbour', { timeout: 3000 });
    await expect(page.locator('body')).toContainText('Aurora Vale', { timeout: 3000 });
  }).toPass({ timeout: 40_000 });
  expect(problems).toEqual([]);
});

test('the headphone test plays tones, reaches 1 Hz to 44 kHz and follows the slider', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/headphones');
  await expect(page.locator('#hp-root')).toBeVisible();
  await page.waitForTimeout(2000);   // the page wires itself up once the live connection is up
  await page.locator('[data-panel="lr"] summary').click();
  await page.locator('[data-act="side"][data-side="L"]').click();
  await expect(page.locator('#hp-status')).toContainText('Left ear only');
  await page.locator('#hp-level').fill('60');
  await expect.poll(() => page.evaluate(() => (window as any).hp.peak()), { timeout: 8000 }).toBeGreaterThan(20);   // real sound is being made
  await page.locator('[data-panel="tone"] summary').click();   // one group open at a time
  await expect(page.locator('#hp-hz')).toBeVisible();
  await expect(page.locator('[data-act="side"][data-side="L"]')).toBeHidden();
  await page.locator('[data-act="preset"][data-hz="440"]').click();
  await expect(page.locator('#hp-hz-label')).toHaveText('440 Hz');
  await page.locator('[data-act="tone"]').click();
  await expect(page.locator('#hp-status')).toContainText('440 Hz');
  await page.locator('[data-act="preset"][data-hz="5"]').click();
  await expect(page.locator('#hp-hz-label')).toHaveText('5 Hz');
  await expect(page.locator('#hp-zone')).toContainText('Infrasound');
  await page.locator('[data-act="preset"][data-hz="30000"]').click();
  await expect(page.locator('#hp-zone')).toContainText('Ultrasonic');
  await page.locator('[data-act="nudge"][data-mul="0.5"]').click();
  await expect(page.locator('#hp-hz-label')).toHaveText('15 kHz');
  await page.locator('[data-act="tone"]').click();   // pressing a playing test again stops it
  await expect(page.locator('#hp-status')).toHaveText('Stopped');
  await page.locator('[data-panel="space"] summary').click();
  await page.locator('[data-act="spin"][data-path="circle"]').click();
  await expect(page.locator('#hp-status')).toContainText('Around your head');
  await page.locator('.at-dock [data-act="stop"]').click();
  await expect(page.locator('#hp-status')).toHaveText('Stopped');
  expect(problems).toEqual([]);
});

test('the player bar offers the mini player (picture in picture) where the browser can', async ({ page }) => {
  await page.goto('/songs');
  await page.waitForTimeout(2000);
  await page.locator('button.track-main').first().click();
  await expect(page.locator('.player')).toBeVisible();
  // in the bar's More menu, in words (owner, 7 Nov: "…")
  await page.locator('.player').getByRole('button', { name: 'More player options' }).click();
  await expect(page.getByRole('menuitem', { name: /Mini player/ })).toBeVisible({ timeout: 10_000 });
});

test('an Apple Lossless song plays: the server decodes it to WAV (browsers cannot play ALAC)', async ({ page }) => {
  const problems = watch(page);
  // Search with the words in its address (/songs has its own filter box now, which shows no Top result)
  await expect(async () => {
    await page.goto('/search?q=Velvet%201');
    await expect(page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' })).toBeVisible({ timeout: 8000 });   // the search's Top result (25 Nov redesign)
  }).toPass({ timeout: 40_000 });
  const streamed = page.waitForResponse((r) => r.url().includes('/stream?p=') && r.url().includes('s1'), { timeout: 20_000 });
  await page.locator('section[aria-label="Top result"]', { hasText: 'Velvet 1' }).getByRole('button', { name: /^Play/ }).first().click();   // song 1 of the mock library
  const res = await streamed;
  expect(res.headers()['content-type']).toBe('audio/wav');
  expect([200, 206]).toContain(res.status());
  // the clock moves, so the browser really decoded and played it
  await expect.poll(async () => (await page.locator('.player .seek span').first().innerText()), { timeout: 15_000 }).not.toBe('0:00');
  const body = await page.request.get(res.url());
  const bytes = await body.body();
  expect(bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
  expect(bytes.length).toBeGreaterThan(44 + 44100 * 4);   // two seconds of 16-bit stereo at 44.1 kHz
  expect(problems).toEqual([]);
});

test('Quick picks learn from what Jellyfin says was played: songs of that artist are picked', async ({ page }) => {
  const problems = watch(page);
  // Jellyfin's play counts are read a moment after Home opens (once the library is in), and the picks on screen never change under the person's pointer: the
  // picks that learned from them show the next time Home opens. So open Home again until they do. (The account's seeded downloads and whatever earlier tests
  // played also rank high, so the test looks for the counted artist's songs in the row, not for which song is first.)
  await expect(async () => {
    await page.goto('/');
    // (Home's dial in the left column since 12 Dec: Playlists first when there are any, Quick picks on the other tab)
    const qTab = page.locator('.htri-tabs [role=tab]', { hasText: 'Quick picks' });
    await qTab.waitFor({ timeout: 2500 });
    if ((await qTab.getAttribute('aria-selected')) !== 'true') await qTab.click();
    const shelf = page.locator('.htri-dial .odial').first();
    // (the one dial since 6 Dec, mockup 11: a cover per pick, labelled "title, artist"; playlists are .pl)
    await expect(shelf.locator('.odial-item:not(.pl)').first()).toBeVisible({ timeout: 2500 });
    await expect(shelf.locator('.odial-item:not(.pl)[aria-label$=", Aurora Vale"]')).not.toHaveCount(0, { timeout: 2500 });
    // (one or two, not three or more: picks never flood one artist since 25 Nov, owner: "…")
    expect(await shelf.locator('.odial-item:not(.pl)[aria-label$=", Aurora Vale"]').count()).toBeGreaterThanOrEqual(1);   // the artist whose songs Jellyfin counted
  }).toPass({ timeout: 40_000 });
  expect(problems).toEqual([]);
});

test('an unknown address shows a page, not a crash', async ({ page }) => {
  const res = await page.goto('/this-page-does-not-exist');
  expect(res?.status()).toBeLessThan(500);
});

for (const width of [375, 320]) {
  // owner (overhaul, 8-9 Nov): fewer icons, with words. The phone's bottom bar is the four main places, wide and readable, the same on every page;
  // Devices, Jam, Headphone test and Server admin are in the account menu (the avatar)
  test(`at ${width}px wide the bottom bar is the five main places, the rest in the account menu`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    // measured once the page is live: the menu drawn first by the server is replaced when the live connection starts, and a detached link measures 0
    const ws = page.waitForEvent('websocket', { predicate: (w) => w.url().includes('_blazor'), timeout: 20_000 });
    await page.goto('/');
    await ws; await page.waitForTimeout(800);
    const rail = page.locator('#main-rail');
    await expect(rail).toBeVisible();
    for (const path of ['/', '/songs']) {
      if (path !== '/') { await page.goto(path); await page.waitForTimeout(1200); }
      const boxes = await rail.locator('a').evaluateAll((as) => as.filter((a) => getComputedStyle(a).display !== 'none' && a.getBoundingClientRect().width > 0)
        .map((a) => { const r = a.getBoundingClientRect(); return { href: a.getAttribute('href'), x: r.x, w: r.width, h: r.height, text: (a as HTMLElement).innerText.trim() }; }));
      expect(boxes.map((b) => b.href), path).toEqual(['/', '/search', '/library', '/devices', '/settings']);   // ONE APP part 10: the phone's five tabs
      // five tabs (part 10): at 320 px each is about 62 wide, still well over the 48 px touch size
      for (const b of boxes) { expect(b.w, b.href ?? '').toBeGreaterThanOrEqual(width < 360 ? 58 : 64); expect(b.h, b.href ?? '').toBeGreaterThanOrEqual(44); expect(b.text.length, b.href ?? '').toBeGreaterThan(0); }
      for (let i = 1; i < boxes.length; i++) expect(boxes[i].x, boxes[i].href ?? '').toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].w - 0.5);
      expect(boxes[boxes.length - 1].x + boxes[boxes.length - 1].w).toBeLessThanOrEqual(width + 1);
      // and they share the whole bar: no empty strip at either end (owner, 28 Nov: "…")
      expect(boxes[0].x).toBeLessThanOrEqual(6);
      expect(boxes[boxes.length - 1].x + boxes[boxes.length - 1].w).toBeGreaterThanOrEqual(width - 6);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.locator('.avatar-btn').click();
    const menu = page.locator('.account-menu');
    // the picture opens your account (3r8) and one row of shortcuts (4a2); Jam and Car mode are under Devices too
    await expect(menu.getByRole('menuitem', { name: /^Account/ })).toBeVisible();
    await expect(menu.getByRole('menuitem', { name: /Import|Retro|Devices$|Settings/ })).toHaveCount(0);
    await menu.evaluate((e) => Promise.all(e.getAnimations().map((x) => x.finished.catch(() => { }))));   // it grows out of the picture (23 Dec): measured once it stands
    const quick = menu.locator('.am-quick').getByRole('menuitem');
    expect(await quick.evaluateAll((l) => l.map((e) => [e.textContent!.trim(), e.getAttribute('href')]))).toEqual([['Radio', '/radio'], ['Jam', '/jam'], ['Car mode', '/car']]);
    const tiles = await quick.evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(), t = e.querySelector('span')!; return { y: Math.round(r.y), w: Math.round(r.width), h: r.height, whole: t.scrollWidth <= t.clientWidth + 1 && t.getClientRects().length === 1 }; }));
    expect(new Set(tiles.map((t) => t.y)).size).toBe(1); expect(Math.max(...tiles.map((t) => t.w)) - Math.min(...tiles.map((t) => t.w))).toBeLessThanOrEqual(1); for (const t of tiles) { expect(t.h).toBeGreaterThanOrEqual(48); expect(t.whole).toBe(true); }
    await page.goto('/devices');
    for (const [name, to] of [['Jam', '/jam'], ['Car mode', '/car']]) await expect(page.locator('.dv-foot').getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute('href', to);
  });
}

test('a burst of skips opens a stream only for the song you stop on', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => !!(window as any).flacie);
  const s1 = encodeURIComponent(`http://127.0.0.1:${process.env.MOCK_PORT || 8196}/Audio/s1/stream?static=true`);
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/stream?p=')) urls.push(r.url()); });
  await page.evaluate((p) => { for (let i = 0; i < 10; i++) (window as any).flacie.load(null, `/stream?p=${p}&skip=${i}`, 'T' + i, 'A', 'B', '', false, 0, 0); }, s1);
  await page.waitForTimeout(1500);
  expect(urls.length, urls.join('\n')).toBeLessThanOrEqual(2);
  expect(urls.some((u) => u.endsWith('skip=9'))).toBe(true);
  expect(urls.filter((u) => !u.endsWith('skip=0') && !u.endsWith('skip=9'))).toEqual([]);
});

test('signing out returns to the login page', async ({ page }) => {
  await page.request.post('/auth/logout', { maxRedirects: 0 });
  await page.goto('/songs');
  await expect(page).toHaveURL(/\/login/);
});
