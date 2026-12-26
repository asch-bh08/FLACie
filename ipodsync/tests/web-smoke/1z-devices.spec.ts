import { test, expect, Page, APIRequestContext } from '@playwright/test';
import * as path from 'node:path';

// Devices, one big device like Home (4d0, 23 Dec): the device that plays on top with everything it can do, all devices as a list (a tap puts one on top),
// and one list of the last day's moments of all of them, from which one is carried on here. The phone's states arrive at /api/where with its Jellyfin token.

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const SHOTS = path.join(__dirname, '..', '..', '..', 'docs', 'screens-devices-2026-11-25');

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

const phone = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': MOCK };
// the mock's songs: s3 "Harbour 3", s4 "Lantern 4", s5 "Paper 5" (Aurora Vale)
const report = (request: APIRequestContext, data: object) => request.post('/api/where', { headers: phone, data });

test.beforeAll(async ({ request }) => {
  await request.get(`${MOCK}/__sessions?on=1`);
  // the phone was on "Lantern 4" at 1:05 in "Road trip"; a tablet that is off now was on "Paper 5"
  expect((await report(request, { deviceId: 'phone-1', device: 'Pixel 8', kind: 'Phone', title: 'Lantern 4', artist: 'Aurora Vale', itemId: 's4',
    positionMs: 65_000, durationMs: 178_000, paused: false, queue: ['s3', 's4', 's5'], index: 1, context: 'Road trip' })).status()).toBe(200);
  await report(request, { deviceId: 'tablet-9', device: 'Galaxy Tab', kind: 'Phone', title: 'Paper 5', artist: 'Aurora Vale', itemId: 's5',
    positionMs: 30_000, durationMs: 185_000, paused: true, queue: ['s5'], index: 0, context: null });
});
// (the phone plays again before each test: Carry on pauses it, and that lasts now as on a real one)
test.beforeEach(async ({ request }) => { await request.get(`${MOCK}/__sessions?on=1`); });
test.afterAll(async ({ request }) => { await request.get(`${MOCK}/__sessions?on=0`); });

test('the phone API: a state needs the token, and comes back with its queue', async ({ request, playwright }) => {
  const anon = await playwright.request.newContext({ baseURL: `http://127.0.0.1:${process.env.WEB_PORT || 5290}` });
  expect((await anon.get('/api/where')).status()).toBe(401);
  expect((await anon.post('/api/where', { data: { deviceId: 'x', title: 'y' } })).status()).toBe(401);
  const list = await (await request.get('/api/where', { headers: phone })).json();
  const dev = list.devices.find((d: any) => d.deviceId === 'phone-1');
  expect(dev.device).toBe('Pixel 8');
  const st = dev.states.find((s: any) => s.title === 'Lantern 4');
  expect(st.context).toBe('Road trip');
  const one = await (await request.get(`/api/where/${st.id}`, { headers: phone })).json();
  expect(one.queue).toEqual(['s3', 's4', 's5']);
  expect(one.index).toBe(1);
});

for (const width of [1280, 390]) {
  test(`Devices at ${width}px: this device, the other devices, and carrying on from where the phone was`, async ({ page }) => {
    const problems: string[] = [];
    page.on('pageerror', (e) => problems.push(e.message));
    await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
    await signIn(page);
    await page.goto('/devices');
    await expect(page.locator('h1')).toHaveText(/Your devices/);
    await expect(page.locator('h1 i')).toHaveText('devices');   // design I: the last word in italics
    // nothing plays here, so the phone that plays stands on top, with its cover behind it and its time as "1:05 of 3:30"
    const top = page.locator('.dv-hero'), list = page.locator('.dv-list'), dev = (n: string) => list.locator(`.dv-dev[data-device="${n}"]`);
    await expect(top).toHaveAttribute('data-device', 'Pixel 8', { timeout: 15_000 });
    await expect(top.locator('.dv-song')).toHaveText('Static 6'); await expect(top.locator('.dv-song i')).toHaveText('6');
    await expect(top.locator('.dv-state')).toHaveText('Playing');
    await expect(top.locator('.dv-time')).toContainText(' of ');
    await expect(top.locator('.dv-fade')).toHaveCount(1);
    for (const label of ['Play here', 'Previous', 'Pause', 'Next']) await expect(top.getByRole('button', { name: label, exact: false }).first()).toBeVisible();
    // all of them are in the list, this one first; the one on top is marked
    await expect(list.locator('.dv-dev').first()).toHaveAttribute('data-device', 'self');
    await expect(dev('self')).toContainText('This browser');
    await expect(dev('Pixel 8')).toHaveAttribute('aria-pressed', 'true'); await expect(dev('Pixel 8')).toContainText('Playing, Static 6');
    // the kind of device stands on the state's own line, before its dot, not on a line of its own
    await expect.poll(() => dev('Pixel 8').locator('small').evaluate((el) => {   // (read in one go: the list redraws with every poll)
      const m = el.querySelector('svg')!.getBoundingClientRect(), d = el.querySelector('.dv-dot')!.getBoundingClientRect();
      return m.width > 0 && d.top > m.top && d.bottom <= m.bottom && d.left >= m.right; })).toBe(true);
    // the tablet is not in the sessions: it says when it was seen, and a tap puts it on top with where it left off
    await expect(dev('Galaxy Tab')).toContainText(/^Galaxy TabOff, seen .*, Paper 5$/);
    await dev('Galaxy Tab').click();
    await expect(top).toHaveAttribute('data-device', 'Galaxy Tab'); await expect(top.locator('.dv-time')).toHaveText('Left at 0:30');
    await expect(top.getByRole('button', { name: /Carry on here/ })).toBeVisible(); await expect(top.getByRole('button', { name: 'Next' })).toHaveCount(0);
    await expect(top).toBeInViewport({ ratio: .6 });   // also after a tap far down a narrow page
    // this one has nothing on it: it says what Play here does
    await dev('self').click(); await expect(top.locator('.dv-song')).toHaveText('Nothing playing');
    await dev('Pixel 8').click(); await expect(top.locator('.dv-song')).toHaveText('Static 6');
    // every button says what it does
    for (const b of await page.locator('.dv button').all()) expect(((await b.innerText()).trim() || (await b.getAttribute('aria-label')) || '').length).toBeGreaterThan(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: path.join(SHOTS, `web-devices-${width}.png`), fullPage: true });

    // Where you were: every device's moments in one list, each with its device, its place and when
    const moments = page.locator('.dv-moment'), moment = page.locator('.dv-moment[data-device="Pixel 8"]', { hasText: 'Lantern 4' }).first();
    await expect(moment.locator('.dv-when b')).toHaveText(/just now|min ago/);
    await expect(moment.locator('.dv-what small')).toHaveText('Pixel 8, at 1:05 in Road trip');
    // the pills narrow the list to one device
    // (in view and at rest first: the sections slide into place as they scroll in, and a press in that same instant lands beside the pill)
    await page.locator('.dv-filter').scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
    await page.locator('.dv-filter').getByRole('tab', { name: 'Galaxy Tab' }).click();
    await expect(moments.filter({ hasNotText: 'Galaxy Tab' })).toHaveCount(0); await expect(moments.first()).toContainText('Paper 5');
    await page.locator('.dv-filter').getByRole('tab', { name: 'All' }).click();
    // what the page asks the browser to play (the mock's FLAC files are not real audio, so the song itself fails and moves on: the ask is what counts)
    await page.evaluate(() => { const f = (window as any).flacie; (window as any).__loads = []; const real = f.load.bind(f);
      f.load = (...a: any[]) => { (window as any).__loads.push({ title: a[2], startAt: a[8] }); return real(...a); }; });
    await expect(moment).toHaveAttribute('aria-label', /^Carry on from Lantern 4 at 1:05, Pixel 8/); await moment.click();
    await expect(page.locator('.toast')).toContainText('Carrying on: Lantern 4');
    // it plays here: the phone's song, from where it was, under the playlist it came from
    await expect.poll(() => page.evaluate(() => (window as any).__loads[0]), { timeout: 15_000 }).toEqual({ title: 'Lantern 4', startAt: 65 });
    await page.screenshot({ path: path.join(SHOTS, `web-devices-carried-on-${width}.png`), fullPage: true });
    expect(problems).toEqual([]);
  });
}

// Taking the music over from a phone that is playing (3k1): from the second it is at, and it is told to stop, whichever button is pressed.
// The mock's phone is always at 1:01 of "Static 6".
const loads = (page: Page) => page.evaluate(() => { const f = (window as any).flacie; (window as any).__loads = []; const real = f.load.bind(f);
  f.load = (...a: any[]) => { (window as any).__loads.push({ title: a[2], startAt: a[8] }); return real(...a); }; });
const first = (page: Page) => expect.poll(() => page.evaluate(() => (window as any).__loads[0]?.title), { timeout: 15_000 }).toBe('Static 6')
  .then(() => page.evaluate(() => (window as any).__loads[0].startAt as number));

test('the strip above the bar shows the phone that plays; Play here goes on from its second and stops it', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const strip = page.locator('.remote-now');
  await expect(strip).toContainText('Listening on Pixel 8', { timeout: 15_000 });
  await expect(strip).toContainText('Static 6');
  await loads(page); await request.get(`${MOCK}/__session-asks`);
  await strip.getByRole('button', { name: 'Play here' }).click();
  const at = await first(page);
  expect(at).toBeGreaterThanOrEqual(61); expect(at).toBeLessThan(70);
  await expect.poll(async () => (await (await request.get(`${MOCK}/__session-asks`)).json()).join(), { timeout: 10_000 }).toContain('Stop');
});

// 24 Dec, 3k1: sent as "the other way round", a second press on a slow line undid the first
test('the strip says pause, then play, and shows each at the press', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const strip = page.locator('.remote-now');
  await expect(strip).toContainText('Listening on Pixel 8', { timeout: 15_000 });
  await request.get(`${MOCK}/__session-asks`);
  await strip.getByRole('button', { name: 'Pause on Pixel 8' }).click();
  await strip.getByRole('button', { name: 'Play on Pixel 8' }).click();
  await expect(strip.getByRole('button', { name: 'Pause on Pixel 8' })).toBeVisible();
  await expect.poll(async () => (await (await request.get(`${MOCK}/__session-asks`)).json()).join(), { timeout: 10_000 }).toBe('Pause,Unpause');
});

test('Carry on from a phone that still plays that song: from where it is now, not its last saved second, and it is paused', async ({ page, request }) => {
  await report(request, { deviceId: 'phone-1', device: 'Pixel 8', kind: 'Phone', title: 'Static 6', artist: 'Aurora Vale', itemId: 's6',
    positionMs: 51_000, durationMs: 210_000, paused: false, queue: ['s6', 's7', 's8'], index: 0, context: 'Road trip' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  await page.goto('/devices');
  await expect(page.locator('.dv-hero[data-device="Pixel 8"] .dv-song')).toHaveText('Static 6', { timeout: 15_000 });
  await loads(page); await request.get(`${MOCK}/__session-asks`);
  await page.getByRole('button', { name: /Carry on from Static 6/ }).first().click();
  const at = await first(page);
  expect(at).toBeGreaterThanOrEqual(61); expect(at).toBeLessThan(70);
  await expect.poll(async () => (await (await request.get(`${MOCK}/__session-asks`)).json()).join(), { timeout: 10_000 }).toContain('Pause');
});

// 22 Dec, 3k1: a very long title and device name at every width, and the other device going away
test('the strip keeps its buttons on the screen with very long names, and goes when the other device does', async ({ page, request }) => {
  try {
    await request.get(`${MOCK}/__sessions?on=1&long=1`);
    await signIn(page);
    const strip = page.locator('.remote-now'); await expect(strip).toContainText('A very long name', { timeout: 15_000 });
    for (const [width, height] of [[320, 568], [390, 844], [820, 1180], [1920, 1080]]) {
      await page.setViewportSize({ width, height }); await page.waitForTimeout(500);
      const r = await strip.evaluate((e) => ({ over: e.scrollWidth - e.clientWidth, high: e.getBoundingClientRect().height,
        off: [...e.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((b) => b.width && (b.left < 0 || b.right > innerWidth || b.bottom > innerHeight)).length }));
      expect(r.over, `${width} px: nothing sticks out`).toBeLessThanOrEqual(1); expect(r.off, `${width} px: every button on the screen`).toBe(0); expect(r.high, `${width} px: one strip, not a block`).toBeLessThan(100);
    }
    // on a phone there is no room for Play here: a press on the words opens Devices, which has it
    await page.setViewportSize({ width: 390, height: 844 }); await strip.getByRole('link', { name: /Open Devices/ }).click();
    await expect(page).toHaveURL(/\/devices$/); await expect(page.locator('.dv-hero').getByRole('button', { name: /Play here/ }).first()).toBeVisible({ timeout: 15_000 });
    // there already, on the smallest phone, the button stands under the strip: the same press brings it into sight, and the time on top runs with the strip's
    await page.setViewportSize({ width: 320, height: 568 }); await page.evaluate(() => scrollTo(0, 0)); await strip.locator('.rn-text').click();
    const here = page.locator('.dv-hero').getByRole('button', { name: /Play here/ }).first();
    await expect.poll(async () => (await here.boundingBox())!.y + (await here.boundingBox())!.height <= (await strip.boundingBox())!.y, { timeout: 5000 }).toBe(true);
    const clock = () => page.locator('.dv-hero .dv-time').first().innerText(), was = await clock(); await expect.poll(clock, { timeout: 2600, intervals: [200] }).not.toBe(was);
    await request.get(`${MOCK}/__sessions?on=0`);
    await expect(strip).toHaveCount(0, { timeout: 12_000 });
  } finally { await request.get(`${MOCK}/__sessions?on=1`); }
});

// 24 Dec, 3k1: the strip answers at the press, an older report does not undo it, and it says so when the other device can't be reached
test('pause on the strip shows at once and stays; a device out of reach is said, and the button goes back', async ({ page, request }) => {
  try {
    await request.get(`${MOCK}/__sessions?on=1`);
    await page.setViewportSize({ width: 390, height: 844 }); await signIn(page);
    const strip = page.locator('.remote-now'); await expect(strip).toContainText('Listening on Pixel 8', { timeout: 15_000 });
    await strip.getByRole('button', { name: 'Pause on Pixel 8' }).click();
    // (the server is asked again only after half a second)
    await expect(strip.getByRole('button', { name: 'Play on Pixel 8' })).toBeVisible({ timeout: 450 });
    await page.waitForTimeout(5000); await expect(strip.getByRole('button', { name: 'Play on Pixel 8' })).toBeVisible();
    await request.get(`${MOCK}/__sessions?on=1&deaf=1`);
    await expect(strip.getByRole('button', { name: 'Pause on Pixel 8' })).toBeVisible({ timeout: 12_000 });
    await strip.getByRole('button', { name: 'Pause on Pixel 8' }).click();
    await expect(page.getByText('Couldn’t reach Pixel 8').first()).toBeVisible({ timeout: 10_000 });
    await expect(strip.getByRole('button', { name: 'Pause on Pixel 8' })).toBeVisible();
  } finally { await request.get(`${MOCK}/__sessions?on=1`); }
});

// 22 Dec, 3s5: the bar says where the music went
test('Send to the phone: the phone is told to play and the bar says so', async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/songs'); await page.locator('.track').first().locator('button.track-main').click();
  await expect(page.locator('.player .bar-text')).toBeVisible();
  // inside the app, so the song stays on
  await page.evaluate(() => (window as any).Blazor.navigateTo('/devices'));
  await request.get(`${MOCK}/__session-asks`);
  // this browser plays, so it stands on top; the phone is picked from the list and gets the song
  await expect(page.locator('.dv-hero')).toHaveAttribute('data-device', 'self');
  await page.locator('.dv-dev[data-device="Pixel 8"]').click({ timeout: 15_000 });
  const send = page.getByRole('button', { name: /^Send this browser.s song to Pixel 8$/ }); await expect(send).toBeVisible({ timeout: 15_000 });
  const said = expect(page.locator('.player .bar-text .says')).toHaveText(/^Playing on \S/, { timeout: 15_000 });
  await send.click(); await said;
  expect(await (await request.get(`${MOCK}/__session-asks`)).json()).toContain('PlayNow');
});
