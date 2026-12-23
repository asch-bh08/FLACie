import { test, expect, Page } from '@playwright/test';

// Devices in the hard cases (4e2, 23 Dec): the cover behind reaches the window's edges, very long names, every size, nothing yet, nothing playing, and a server that does not answer.
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`, PHONE = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': MOCK };
const LONG = 'A very long name that goes on and on, with a remix, a feature and the year it came out, far wider than any screen';
async function signIn(page: Page, user = 'tester') {
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await page.waitForTimeout(1000);
}
const top = (page: Page) => page.locator('.dv-hero');
test.afterEach(async ({ request }) => { await request.get(`${MOCK}/__sessions?on=0`); await request.get(`${MOCK}/__outage?ms=0`); });

test('nothing yet: a word for it, no empty page', async ({ page }) => {
  await signIn(page, 'newcomer'); await page.goto('/devices');   // (an account no other test plays on: the Jam's tests had left songs on 'listener')
  await expect(top(page).locator('.dv-song')).toHaveText('Nothing playing', { timeout: 15_000 }); await expect(page.locator('.dv-alone')).toContainText('Only this browser so far');
  await expect(page.locator('.dv-where')).toContainText('Nothing yet'); await expect(page.locator('.dv-last')).toHaveCount(0); await expect(page.locator('.dv-boxes a')).toHaveCount(2);
});

test('very long names at every size: whole, inside the window, the cover behind from edge to edge', async ({ page, request }) => {
  test.setTimeout(90_000);
  await request.get(`${MOCK}/__sessions?on=1&long=1`);
  for (let i = 0; i < 9; i++) expect((await request.post('/api/where', { headers: PHONE, data: { deviceId: `long-${i % 2}`, device: i % 2 ? LONG : 'Kitchen', kind: 'Phone', title: `${LONG} ${i}`, artist: LONG, itemId: `s${i + 2}`, positionMs: 65_000, durationMs: 178_000, paused: true, queue: [`s${i + 2}`], index: 0, context: LONG } })).ok()).toBeTruthy();
  await signIn(page); await page.goto('/devices'); await expect(top(page).locator('.dv-song')).toContainText('A very long name', { timeout: 15_000 });
  for (const [w, h] of [[320, 568], [390, 844], [673, 841], [820, 1180], [1366, 700], [2560, 1300]]) {
    await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const seen = (e: Element) => (e as HTMLElement).offsetParent !== null, box = (e: Element) => e.getBoundingClientRect(), f = box(document.querySelector('.dv-fade')!);
      const parts = [...document.querySelectorAll('.dv-who, .dv-song, .dv-artist, .dv-bar, .dv-time, .dv-actions button, .dv-remote button, .dv-dev, .dv-moment, .dv-more, .dv-boxes a, .dv-h')].filter(seen);
      const hero = [...document.querySelectorAll('.dv-who, .dv-song, .dv-artist, .dv-time, .dv-actions, .dv-remote')].filter((e) => seen(e) && box(e).height).map(box);
      return { page: document.documentElement.scrollWidth - innerWidth, out: parts.filter((e) => box(e).left < -1 || box(e).right > innerWidth + 1).map((e) => e.className),
        small: [...document.querySelectorAll('.dv button, .dv-boxes a')].filter(seen).filter((e) => box(e).height < 40).map((e) => e.className),
        over: hero.slice(1).filter((b, i) => b.top < hero[i].bottom - 2).length, fade: [f.left <= 0, f.right >= innerWidth, f.top <= 0] };
    });
    expect(r, `${w}x${h}`).toEqual({ page: expect.any(Number), out: [], small: [], over: 0, fade: [true, true, true] }); expect(r.page, `${w}x${h}`).toBeLessThanOrEqual(1);
  }
  // six moments, then the whole day
  const n = page.locator('.dv-moment'); await expect(n).toHaveCount(6); await page.locator('.dv-more').click(); await expect.poll(() => n.count()).toBeGreaterThan(6);
});

// the ground behind the words, measured on the screen itself with the words away, under a cover that is all white: the words are nearly white
test('the words read over a white cover', async ({ page, request }) => {
  await request.get(`${MOCK}/__sessions?on=1`);
  const white = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#fff"/></svg>');
  await page.route(/\/(art|cover)/i, (r) => r.request().resourceType() === 'image' ? r.fulfill({ contentType: 'image/svg+xml', body: white }) : r.fallback());
  await signIn(page); await page.goto('/devices'); const behind = page.locator('.dv-fade img').last(); await expect(behind).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => behind.evaluate((i: HTMLImageElement) => i.complete ? i.naturalWidth : 0)).toBe(600);
  await page.addStyleTag({ content: '.dv-words, .dv-art, .rail > *, .topbar > * { visibility: hidden !important; }' });
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
    const b64 = (await page.screenshot()).toString('base64');
    const most = await page.evaluate(async ([b, spots]) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d')!; x.drawImage(i, 0, 0);
      return (spots as number[][]).map(([l, t, ww, hh]) => { const d = x.getImageData(l, t, ww, hh).data; let m = 0; for (let k = 0; k < d.length; k += 4) m = Math.max(m, d[k], d[k + 1], d[k + 2]); return m; }); }, [b64, w > 900 ? [[20, 90, 180, 180], [612, 120, 400, 160]] : [[100, 10, 200, 40], [60, 320, 270, 120]]] as const);
    for (const m of most) { expect(m, `${w}: ${most}`).toBeLessThan(118); expect(m, `${w}: the cover is there, ${most}`).toBeGreaterThan(30); }
  }
});

test('nothing plays anywhere: the newest moment is one press away; the page stays when Jellyfin does not answer', async ({ page, request }) => {
  await request.post('/api/where', { headers: PHONE, data: { deviceId: 'phone-1', device: 'Pixel 8', kind: 'Phone', title: 'Lantern 4', artist: 'Aurora Vale', itemId: 's4', positionMs: 65_000, durationMs: 178_000, paused: true, queue: ['s3', 's4', 's5'], index: 1, context: 'Road trip' } });
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await signIn(page); await page.goto('/devices');
  const on = page.locator('.dv-last'); await expect(on).toHaveText('Carry on with Lantern 4', { timeout: 15_000 }); await expect(page.locator('.dv-from')).toHaveText(/^Pixel 8, (just now|\d+ min ago), at 1:05 in Road trip$/);
  await expect(top(page)).not.toContainText('Play here');   // (no device has a song to bring over)
  await request.get(`${MOCK}/__outage?ms=6000`); await page.waitForTimeout(5000);   // (the page asks for the devices every 4 s)
  await expect(on).toBeVisible(); await expect(page.locator('.dv-moment').first()).toBeVisible(); await request.get(`${MOCK}/__outage?ms=0`);
  await page.evaluate(() => { const f = (window as any).flacie, real = f.load.bind(f); (window as any).__loads = []; f.load = (...a: any[]) => { (window as any).__loads.push([a[2], a[8]]); return real(...a); }; });
  await on.click(); await expect.poll(() => page.evaluate(() => (window as any).__loads[0])).toEqual(['Lantern 4', 65]);
  await expect(page.locator('.toast')).toContainText('Carrying on: Lantern 4'); expect(errors).toEqual([]);
});
