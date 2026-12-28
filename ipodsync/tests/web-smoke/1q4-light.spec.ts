import { test as plain, expect, Page, CDPSession } from '@playwright/test';
import * as fs from 'node:fs';
import { setupDone } from './setup-done';
import { ownServer } from './own-server';

// How heavy the website may be (1q4, 25 Dec): one limit per number, and this fails when one is passed. The old speed test only wrote its times down.
// Bytes and questions are the same on every PC, so those limits are tight (about a tenth above what it is). Time of the processor is not, so it is
// counted in the browser's own work and has twice the room. A limit goes up only on purpose, with the reason beside it.
// On a server of its own: Search and Home list what was played and looked for, so the weight hung on which tests happened to run before (a new spec file moves them all).
const test = plain.extend<object, { own: string }>({
  own: [async ({}, use) => { const s = await ownServer(); await use(s.base); await s.stop(); }, { scope: 'worker', timeout: 120_000 }],
  baseURL: async ({ own }, use) => use(own),
});
test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, trace: 'off', video: 'off' });   // (a recording costs the page work of its own)

const LIMIT = {   // (beside each: what it was on 25 Dec)
  firstKb: 450, firstAsks: 88,         // 351 to 408 and 63 to 80: the first visit of a new browser, sign-in page and Home, covers left out of the KB
  againKb: 102, againAsks: 80,         // 89 to 94 and 66 to 72: Home opened again, nearly all of the questions its covers. (It was 30 and 68, measured on the welcome of a first run instead of Home, 26 Dec; a page itself is sent unpacked on purpose, see Program.cs)
  pageKb: 75,                          // 28 to 65: any other page opened from its address
  stillAsks: 32,                       // 28: questions in 20 s of listening, besides the music itself. The songs here last 3 s, so seven begin: four each (cover, wave)
  stillBusy: 10, playBusy: 12, npBusy: 25,   // 0.1, 5 and 10: the page's own work, in per cent of one processor: nothing playing, a list with a song on, Now Playing
  heapMb: 12, nodes: 25000,            // 4.7 and 21,000 to 22,900 (16,100 with the welcome in Home's place): after a walk through the big pages, the last ones kept ready for going back
};
const seen: [string, number, number][] = [];
const under = (what: string, is: number, most: number) => { seen.push([what, Math.round(is * 10) / 10, most]); expect.soft(is, `${what}: at most ${most}`).toBeLessThanOrEqual(most); };
test.afterAll(() => { const l = seen.map(([w, i, m]) => `${w}: ${i} (most ${m})`).join('\n'); console.log(l); fs.mkdirSync('test-results', { recursive: true }); fs.appendFileSync('test-results/light.txt', l + '\n'); });

// Home itself is weighed, not the setup guide and the welcome that stand in its place until they are closed: which of the two it was hung on the tests before this one
test.beforeEach(async ({ browser }) => {
  const c = await browser.newContext(), page = await c.newPage(); await signIn(page); await setupDone(page);
  const w = page.getByRole('region', { name: 'Welcome to FLACie' }); if (await w.isVisible()) { await w.getByRole('button', { name: 'Got it' }).click(); await expect(w).toHaveCount(0); }
  await expect(page.locator('.shelf-head').first()).toBeVisible(); await c.close();
});
async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await live(page);
}
const live = async (page: Page) => { await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForLoadState('load'); await page.waitForTimeout(1500); };
/** Counts what comes over the line, as it comes (packed). A cover is the library's own weight, not the app's: left out of the bytes, counted as a question. */
async function meter(page: Page) {
  const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  const kind = new Map<string, string>(); let kb = 0, asks = 0; const names: string[] = [], path = new Map<string, string>(); let big: [number, string][] = [];
  cdp.on('Network.requestWillBeSent', (e) => { if (/^(data|blob):/.test(e.request.url)) return; asks++; kind.set(e.requestId, e.type ?? ''); names.push(new URL(e.request.url).pathname); path.set(e.requestId, new URL(e.request.url).pathname); });
  cdp.on('Network.loadingFinished', (e) => { if (!['Image', 'Media'].includes(kind.get(e.requestId) ?? '')) { kb += e.encodedDataLength / 1024; big.push([Math.round(e.encodedDataLength / 1024), path.get(e.requestId) ?? '?']); } });
  return { cdp, take: () => { const r = { kb, asks, names: names.splice(0), big: big.sort((a, b) => b[0] - a[0]).slice(0, 8).map(([k, n]) => `${k} KB ${n}`).join(', ') }; kb = asks = 0; big = []; return r; } };
}
const metric = async (cdp: CDPSession, n: string) => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === n)!.value;
const busy = async (page: Page, cdp: CDPSession, secs: number) => { const a = await metric(cdp, 'TaskDuration'); await page.waitForTimeout(secs * 1000); return (await metric(cdp, 'TaskDuration') - a) / secs * 100; };

test('opening the website stays light: what is fetched and how often it asks', async ({ page }) => {
  test.setTimeout(120_000);
  const m = await meter(page); await signIn(page);
  const first = m.take(); under('first visit KB', first.kb, LIMIT.firstKb); under('first visit requests', first.asks, LIMIT.firstAsks);
  const answer = await page.goto('/'), rows = ((await answer!.text()).match(/<li class="track[ "]/g) ?? []).length; await live(page);
  // (the songs of the pick in the middle are in the answer, 2.4 KB each: a long album drawn as the first pick made Home 40 KB heavier than a short one, 28 Dec. Up to 22 is what the limit was set with)
  expect(rows, 'songs of the pick sent before Show all').toBeLessThanOrEqual(24);
  const again = m.take(); console.log(`Home again: ${rows} songs of the pick`); under('Home again KB, a long pick\'s further songs left out', again.kb - Math.max(0, rows - 22) * 2.4, LIMIT.againKb); console.log('first visit, the heaviest: ' + first.big + '\nHome again, the heaviest: ' + again.big); under('Home again requests', again.asks, LIMIT.againAsks);
  for (const p of ['/library', '/songs', '/albums', '/search', '/radio', '/settings']) { await page.goto(p); await live(page); const t = m.take(); if (t.kb > 60) console.log(`${p}, the heaviest: ${t.big}`); under(`${p} KB`, t.kb, LIMIT.pageKb); }
});

test('a page nobody touches rests, and long use does not fill the memory', async ({ page }) => {
  test.setTimeout(240_000);
  const m = await meter(page); await signIn(page);
  await page.goto('/songs'); await live(page); await page.waitForTimeout(3000);
  under('still page busy %', await busy(page, m.cdp, 10), LIMIT.stillBusy);
  await page.goto('/artist/Hires%20Lab'); await live(page);
  await page.locator('main a[href*="/album/"]', { hasText: 'Lab Album' }).first().click();
  await page.locator('.tracks .track-main').first().click(); await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  await page.waitForTimeout(5000); m.take();
  under('list with a song on busy %', await busy(page, m.cdp, 20), LIMIT.playBusy);
  // the next songs are read ahead in pieces while one plays: that is music, not the page asking for things
  const quiet = m.take().names.filter((n) => n !== '/stream'); under('requests in 20 s of listening', quiet.length, LIMIT.stillAsks);
  if (quiet.length > LIMIT.stillAsks) seen.push([`asked: ${quiet.join(' ').slice(0, 1500)}`, quiet.length, LIMIT.stillAsks]);
  await page.getByRole('button', { name: 'Open Now Playing' }).click(); await page.getByRole('tab', { name: 'Up next', exact: true }).click(); await page.waitForTimeout(3000);
  under('Now Playing busy %', await busy(page, m.cdp, 10), LIMIT.npBusy);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) for (const p of ['Library', 'Search', 'Home']) { await page.getByRole('link', { name: p, exact: true }).first().click(); await page.waitForTimeout(1200); }
  await m.cdp.send('HeapProfiler.collectGarbage'); under('page memory MB', await metric(m.cdp, 'JSHeapUsedSize') / 1048576, LIMIT.heapMb); under('page parts', await metric(m.cdp, 'Nodes'), LIMIT.nodes);
});
