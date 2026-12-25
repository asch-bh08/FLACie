import { test, expect, Page, CDPSession } from '@playwright/test';
import * as fs from 'node:fs';

// How heavy the website may be (1q4, 25 Dec): one limit per number, and this fails when one is passed. The old speed test only wrote its times down.
// Bytes and questions are the same on every PC, so those limits are tight (about a tenth above what it is). Time of the processor is not, so it is
// counted in the browser's own work and has twice the room. A limit goes up only on purpose, with the reason beside it.
test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, trace: 'off', video: 'off' });   // (a recording costs the page work of its own)

const LIMIT = {
  firstKb: 900, firstAsks: 90,         // the first visit of a new browser: sign-in page and Home, covers left out
  againKb: 150, againAsks: 45,         // Home opened again
  pageKb: 150,                         // any other page opened from its address
  stillAsks: 6,                        // questions in 20 s on a page nobody touches, a song playing
  stillBusy: 10, playBusy: 10, npBusy: 30,   // the page's own work, in per cent of one processor: nothing playing, a list with a song on, Now Playing
  heapMb: 40, nodes: 9000,             // after a walk through the big pages
};
const seen: [string, number, number][] = [];
const under = (what: string, is: number, most: number) => { seen.push([what, Math.round(is * 10) / 10, most]); expect.soft(is, `${what}: at most ${most}`).toBeLessThanOrEqual(most); };
test.afterAll(() => { const l = seen.map(([w, i, m]) => `${w}: ${i} (most ${m})`).join('\n'); console.log(l); fs.mkdirSync('test-results', { recursive: true }); fs.appendFileSync('test-results/light.txt', l + '\n'); });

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
  const kind = new Map<string, string>(); let kb = 0, asks = 0; const names: string[] = [];
  cdp.on('Network.requestWillBeSent', (e) => { if (/^(data|blob):/.test(e.request.url)) return; asks++; kind.set(e.requestId, e.type ?? ''); names.push(new URL(e.request.url).pathname); });
  cdp.on('Network.loadingFinished', (e) => { if (!['Image', 'Media'].includes(kind.get(e.requestId) ?? '')) kb += e.encodedDataLength / 1024; });
  return { cdp, take: () => { const r = { kb, asks, names: names.splice(0) }; kb = asks = 0; return r; } };
}
const metric = async (cdp: CDPSession, n: string) => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === n)!.value;
const busy = async (page: Page, cdp: CDPSession, secs: number) => { const a = await metric(cdp, 'TaskDuration'); await page.waitForTimeout(secs * 1000); return (await metric(cdp, 'TaskDuration') - a) / secs * 100; };

test('opening the website stays light: what is fetched and how often it asks', async ({ page }) => {
  test.setTimeout(120_000);
  const m = await meter(page); await signIn(page);
  const first = m.take(); under('first visit KB', first.kb, LIMIT.firstKb); under('first visit requests', first.asks, LIMIT.firstAsks);
  await page.goto('/'); await live(page);
  const again = m.take(); under('Home again KB', again.kb, LIMIT.againKb); under('Home again requests', again.asks, LIMIT.againAsks);
  for (const p of ['/library', '/songs', '/albums', '/search', '/radio', '/settings']) { await page.goto(p); await live(page); under(`${p} KB`, m.take().kb, LIMIT.pageKb); }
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
  const quiet = m.take(); under('requests in 20 s of listening', quiet.asks, LIMIT.stillAsks); if (quiet.asks > LIMIT.stillAsks) console.log(quiet.names.join(' '));
  await page.getByRole('button', { name: 'Open Now Playing' }).click(); await page.getByRole('tab', { name: 'Up next', exact: true }).click(); await page.waitForTimeout(3000);
  under('Now Playing busy %', await busy(page, m.cdp, 10), LIMIT.npBusy);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) for (const p of ['Library', 'Search', 'Home']) { await page.getByRole('link', { name: p, exact: true }).first().click(); await page.waitForTimeout(1200); }
  await m.cdp.send('HeapProfiler.collectGarbage'); under('page memory MB', await metric(m.cdp, 'JSHeapUsedSize') / 1048576, LIMIT.heapMb); under('page parts', await metric(m.cdp, 'Nodes'), LIMIT.nodes);
});
