import { test, expect, BrowserContext, Page } from '@playwright/test';
import net from 'node:net';
import { setupDone } from './setup-done';
import { ownServer } from './own-server';

// 4l1, part 4 (27 Dec): the site opens with the last Home at once, from this browser, and the real one takes its place as it comes. It is one sign-in's: nobody
// signed out, and nobody else signed in on this browser, ever sees it. Looked at through a line that can hold the server's Home back.
test.use({ serviceWorkers: 'allow', viewport: { width: 1280, height: 800 } });
test.describe.configure({ timeout: 120_000 });
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT || 8196}`;
const TO = Number(process.env.WEB_PORT || 0);
let web = '', hold = 0, homes = 0, down = false, line: net.Server; const open = new Set<net.Socket>();
const cut = () => { down = true; for (const c of open) c.destroy(); };
test.beforeAll(async ({}, info) => {
  const to = TO || Number(new URL(info.project.use.baseURL!).port);
  line = net.createServer((c) => {
    if (down) { c.destroy(); return; } open.add(c); c.on('close', () => open.delete(c));
    const o = net.connect(to, '127.0.0.1'); let turn = Promise.resolve();
    c.on('data', (b) => { const home = /^GET \/ HTTP/.test(b.subarray(0, 12).toString('latin1')); if (home) homes++; const wait = home ? hold : 0; turn = turn.then(async () => { if (wait) await new Promise((r) => setTimeout(r, wait)); if (!o.destroyed) o.write(b); }); });
    o.on('data', (b) => c.write(b)); c.on('close', () => o.destroy()); o.on('close', () => c.end()); c.on('error', () => o.destroy()); o.on('error', () => c.destroy());
  });
  await new Promise<void>((ok) => line.listen(0, '127.0.0.1', ok)); web = `http://127.0.0.1:${(line.address() as net.AddressInfo).port}`;
});
test.afterAll(async ({ request }) => { line.close(); await request.get(`${MOCK}/__revoke`); });
test.beforeEach(async ({ context }) => {
  hold = 0; down = false;
  // every kept Home that is ever put into a page says so, also in a page that is gone a moment later
  await context.addInitScript(() => { new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if ((n as Element).className === 'home-last') console.log('KEPT HOME SHOWN ' + JSON.parse(localStorage.getItem('flacie.home') || '{}').who); }).observe(document, { childList: true, subtree: true }); });
});
const shown = (page: Page) => { const l: string[] = []; page.on('console', (m) => { if (m.text().startsWith('KEPT HOME SHOWN')) l.push(m.text().split(' ')[3]); }); return l; };
async function signIn(page: Page, name = 'tester') {
  await page.goto(web + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill(name); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}
const live = (page: Page) => page.locator('html[data-live]').waitFor({ state: 'attached', timeout: 30_000 });
/** Signed in, Home looked at for a while: it is kept, and the worker is there. */
async function ready(context: BrowserContext, name = 'tester') {
  const page = await context.newPage(); await signIn(page, name); await live(page); await setupDone(page);
  await page.goto(web + '/'); await live(page); await expect(page.locator('body > .app .home-tri')).toBeVisible();
  await expect.poll(() => page.evaluate(async () => !!localStorage.getItem('flacie.home') && !!navigator.serviceWorker.controller || !!localStorage.getItem('flacie.home') && !!(await navigator.serviceWorker.getRegistration())?.active && !!(await caches.match('/__shell'))), { timeout: 40_000 }).toBe(true);
  return page;
}

test('the site opens with the last Home while the server has not answered yet, and the real one takes over', async ({ context }) => {
  const first = await ready(context); const at = async (p: Page, s: string) => p.locator(s).first().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); });
  const was = await at(first, '.home-tri'), top = await at(first, '.topbar'); await first.close();
  const page = await context.newPage(), wrong: string[] = []; page.on('pageerror', (e) => wrong.push(e.message));
  hold = 3000; await page.goto(web + '/', { waitUntil: 'commit' });
  await expect(page.locator('.home-last .home-tri')).toBeVisible({ timeout: 2000 });
  await expect(page.locator('body > .app')).toHaveCount(0);   // (nothing of the server's is there yet)
  expect(await at(page, '.home-last .home-tri')).toEqual(was); expect(await at(page, '.home-last .topbar')).toEqual(top);
  await expect.poll(() => page.locator('.home-last .home-tri img').evaluateAll((l) => l.filter((i) => (i as HTMLImageElement).naturalWidth > 0).length)).toBeGreaterThan(0);
  await expect(page.locator('.home-last')).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('body > .app .home-tri')).toBeVisible(); await expect(page.locator('.app')).toHaveCount(1); await live(page);
  expect(await at(page, '.home-tri')).toEqual(was); expect(await page.locator('html').getAttribute('class')).not.toContain('home-last-on');
  await page.locator('body > .app .home-tri').getByRole('tab', { name: 'Quick picks' }).click();   // (it is the live one)
  await page.locator('.rail-main a[href="/library"]').click(); await expect(page).toHaveURL(/\/library$/);
  expect(wrong).toEqual([]);
});

test('a link of the last Home works before the server has answered; every other address, and a reload, comes straight from the server', async ({ context }) => {
  await (await ready(context)).close(); const page = await context.newPage(), l = shown(page);
  hold = 4000; await page.goto(web + '/', { waitUntil: 'commit' }); await page.locator('.home-last .rail-main a[href="/library"]').click(); await expect(page).toHaveURL(/\/library$/, { timeout: 3500 });
  hold = 0; await live(page); expect(l.length).toBe(1);
  for (const p of ['/songs', '/?q=velvet']) { await page.goto(web + p); await live(page); }
  await page.goto(web + '/'); await live(page); expect(l.length).toBe(2);
  await page.reload(); await live(page); expect(l.length).toBe(2);
});

test('signed out, or another person signed in here: the last Home is never on the screen', async ({ context, browser }) => {
  const page = await ready(context), l = shown(page); const mine = (await page.evaluate(() => localStorage.getItem('flacie.home')))!; expect(mine.length).toBeGreaterThan(1000); const who = JSON.parse(mine).who; expect(who).toMatch(/^[0-9a-f]{24}$/);   // (the next person's own last Home may well be shown to them)
  const kept = () => page.evaluate(() => localStorage.getItem('flacie.home')), put = () => page.evaluate((v) => localStorage.setItem('flacie.home', v), mine);
  // signed out by the button: gone from the browser
  await page.evaluate(() => { const f = document.createElement('form'); f.method = 'post'; f.action = '/auth/logout'; document.body.append(f); f.submit(); });
  await page.waitForURL(/\/login/); expect(await kept()).toBeNull(); expect((await context.cookies(web)).map((c) => c.name)).not.toContain('flacie.who');
  // even if it had stayed behind: not for somebody signed out …
  await put(); hold = 1200; await page.goto(web + '/'); await expect(page).toHaveURL(/\/login/); expect(l).toEqual([]); expect(await kept()).toBeNull();
  l.length = 0;
  // … and not for the next person, neither at the sign-in itself nor at any opening after it
  await put(); await page.evaluate(() => 0); hold = 0; await page.locator('#jf-form').waitFor(); await signInHere(page, 'listener', put); await live(page); expect(l).not.toContain(who);
  await put(); hold = 1200; await page.goto(web + '/'); await live(page); expect(l).not.toContain(who); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('flacie.home') || '{}').who || '')).not.toBe(JSON.parse(mine).who);
  hold = 0;
  // a browser never signed in: the ordinary way to the sign-in page
  const other = await browser.newContext({ serviceWorkers: 'allow' }), p2 = await other.newPage(); await p2.goto(web + '/'); await expect(p2).toHaveURL(/\/login/); await expect(p2.locator('.home-last')).toHaveCount(0); await other.close();
});
test('an account whose sign-in the music server has taken back: signed out here, and its last Home is not shown to its next sign-in either', async ({ context, request }) => {
  const page = await ready(context, 'dropped'), l = shown(page), mine = (await page.evaluate(() => localStorage.getItem('flacie.home')))!; const who = JSON.parse(mine).who;
  await request.get(`${MOCK}/__revoke?on=1`);
  // (the server learns of it at the next song: from then on the browser is signed out)
  await page.goto(web + '/artist/Aurora%20Vale'); await live(page); await page.getByRole('button', { name: /^Play/ }).first().click();
  await page.waitForURL((u) => u.pathname.startsWith('/login'), { timeout: 30_000 });
  expect(await page.evaluate(() => localStorage.getItem('flacie.home'))).toBeNull(); expect((await context.cookies(web)).map((c) => c.name)).not.toContain('flacie.who');
  await request.get(`${MOCK}/__revoke`); l.length = 0; await signInHere(page, 'dropped', () => page.evaluate((v) => localStorage.setItem('flacie.home', v), mine)); await live(page);
  // (the note of the sign-in is written as Home is opened: so once without it, and once with it)
  for (let i = 0; i < 2; i++) { await page.evaluate((v) => localStorage.setItem('flacie.home', v), mine); await page.goto(web + '/'); await live(page); expect(l).not.toContain(who); }
  expect((await context.cookies(web)).find((c) => c.name === 'flacie.who')!.value).not.toBe(who);   // the same person, another sign-in
});

test('the server cannot be reached: the browser says so; signed out, nothing of Home is shown even then', async ({ context }) => {
  const page = await ready(context), l = shown(page), mine = (await page.evaluate(() => localStorage.getItem('flacie.home')))!;
  cut(); await page.goto(web + '/', { waitUntil: 'commit' }).catch(() => { }); await expect.poll(() => page.evaluate(() => document.querySelector('.app, .home-last') ? 'home' : location.protocol).catch(() => 'on its way'), { timeout: 15_000 }).toBe('chrome-error:');
  down = false; await page.goto(web + '/'); await live(page); await expect(page.locator('body > .app .home-tri')).toBeVisible();   // back as ever
  await page.evaluate(() => { const f = document.createElement('form'); f.method = 'post'; f.action = '/auth/logout'; document.body.append(f); f.submit(); }); await page.waitForURL(/\/login/);
  await page.evaluate((v) => localStorage.setItem('flacie.home', v), mine); const n = l.length;
  cut(); await page.goto(web + '/').catch(() => { }); await expect.poll(() => page.evaluate(() => location.protocol).catch(() => 'on its way')).toBe('chrome-error:'); expect(l.length).toBe(n);
});

async function signInHere(page: Page, name: string, left: () => Promise<unknown>) {
  if (!await page.locator('#user').isVisible()) await page.locator('#jf-form summary').click();
  await page.locator('#user').fill(name); await page.locator('#password').fill('pw'); await left();
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
}

test('a sign-in that has ended elsewhere, and a new version of the site: what the server says stands', async ({ context }) => {
  const page = await ready(context), l = shown(page);
  // a new version: the head it kept is not the head any more. Once anew, then as ever
  await page.evaluate(async () => { const c = await caches.open('flacie-shell-1'), s = await (await c.match('/__shell'))!.json(); s.head += '<!-- old -->'; await c.put('/__shell', new Response(JSON.stringify(s))); });
  const n = homes; await page.goto(web + '/', { waitUntil: 'commit' }); await expect(page.locator('body > .app .home-tri')).toBeVisible({ timeout: 20_000 }); await live(page); await expect(page.locator('.home-last')).toHaveCount(0); expect(homes - n).toBe(2);
  const m = l.length; await page.goto(web + '/'); await live(page); expect(l.length).toBe(m + 1);
  // the sign-in itself gone, only the note of it left: to the sign-in page, and nothing is kept
  await context.clearCookies({ name: 'flacie' }); await page.goto(web + '/', { waitUntil: 'commit' }); await expect(page).toHaveURL(/\/login/, { timeout: 15_000 });
  await expect(page.locator('.home-last')).toHaveCount(0); await expect.poll(() => page.evaluate(() => localStorage.getItem('flacie.home'))).toBeNull(); expect((await context.cookies(web)).map((c) => c.name)).not.toContain('flacie.who');
});

test('switched off for everyone: the worker leaves the browser by itself, also where the page does nothing for it, and nothing is kept or shown', async ({ context }) => {
  const own = await ownServer(), shared = web;
  try {
    web = own.base; let page = await ready(context); const has = (p: Page) => p.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length, localStorage.getItem('flacie.home') ? 1 : 0].join());
    expect(await has(page)).toBe('1,1,1'); await page.close();
    process.env.FLACIE_LAST_HOME = 'off'; await own.restart();
    // the page's own script cannot ask for the new one here: the browser does it, as it would with a worker that is broken
    await context.addInitScript(() => { navigator.serviceWorker.register = () => new Promise(() => { }); });
    page = await context.newPage(); await page.goto(web + '/'); await live(page);
    await expect.poll(() => has(page), { timeout: 60_000 }).toBe('0,0,0');
    const l = shown(page); await page.goto(web + '/songs'); await page.goto(web + '/'); await live(page); await expect(page.locator('body > .app .home-tri')).toBeVisible();
    expect(l).toEqual([]); expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(false); expect((await context.cookies(web)).map((c) => c.name)).not.toContain('flacie.who');
  } finally { delete process.env.FLACIE_LAST_HOME; web = shared; await own.stop(); }
});
