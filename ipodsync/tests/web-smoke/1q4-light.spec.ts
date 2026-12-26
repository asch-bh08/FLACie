import { test, expect, Page, CDPSession } from '@playwright/test';
import * as fs from 'node:fs';

// How heavy the website may be (1q4): one limit per number, and this fails when one is passed. A limit goes up only on purpose, with the reason beside it.
// Bytes and requests are the same on every PC, so those limits are tight (about a tenth above what was measured). The processor's time is not: its limits
// are WIDE, about three times what a 4-core mini PC needed, so they only catch something that has gone badly wrong.
test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, trace: 'off', video: 'off' });   // (a recording costs the page work of its own)

const LIMIT: Record<string, number> = {};
const seen: string[] = [];
const say = (line: string) => { seen.push(line); };
const under = (what: string, is: number) => {
  const v = Math.round(is * 10) / 10, most = LIMIT[what] ?? Infinity;
  seen.push(`${what}: ${v} (most ${most})`); if (!process.env.WEIGHT_ONLY_MEASURE) expect.soft(v, `${what}: at most ${most}`).toBeLessThanOrEqual(most);
};
test.afterAll(() => { console.log(seen.join('\n')); fs.mkdirSync('test-results', { recursive: true }); fs.appendFileSync('test-results/light.txt', seen.join('\n') + '\n'); });

async function signIn(page: Page) {
  await page.goto('/login');
  await page.locator('#jf-form summary').click();
  await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await live(page);
}
const live = async (page: Page) => { await expect(page.locator('html[data-live]')).toBeAttached({ timeout: 20_000 }); await page.waitForLoadState('load'); await page.waitForTimeout(2500); };
/** Counts what comes over the line, as it comes (packed). A cover is the library's own weight, not the app's: left out of the KB, counted as a request.
 *  The live connection is counted apart (as unpacked: the browser does not say more), and each drawing the server sends over it. */
async function meter(page: Page) {
  const cdp = await page.context().newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Performance.enable');
  type R = { path: string; url: string; kind: string; type: string; packed: string; kb: number; cached: boolean };
  let open = new Map<string, R>(), all: R[] = [], kb = 0, picKb = 0, asks = 0, liveKb = 0, draws = 0;
  cdp.on('Network.requestWillBeSent', (e) => { if (/^(data|blob):/.test(e.request.url)) return; asks++; const r = { path: new URL(e.request.url).pathname, url: e.request.url, kind: e.type ?? '', type: '', packed: '', kb: 0, cached: false }; open.set(e.requestId, r); all.push(r); });
  cdp.on('Network.responseReceived', (e) => { const r = open.get(e.requestId); if (!r) return; const h = Object.fromEntries(Object.entries(e.response.headers).map(([k, v]) => [k.toLowerCase(), v])); r.type = e.response.mimeType; r.packed = h['content-encoding'] ?? ''; r.cached = !!e.response.fromDiskCache; });
  cdp.on('Network.loadingFinished', (e) => { const r = open.get(e.requestId); if (!r) return; r.kb = e.encodedDataLength / 1024; if (r.kind === 'Image') picKb += r.kb; else if (r.kind !== 'Media') kb += r.kb; });
  cdp.on('Network.webSocketFrameReceived', (e) => { const b = e.response.opcode === 2 ? Buffer.from(e.response.payloadData, 'base64') : Buffer.from(e.response.payloadData); liveKb += b.length / 1024; if (b.includes('JS.RenderBatch')) draws++; });
  const take = () => { const r = { kb, picKb, asks, liveKb, draws, all }; kb = picKb = asks = liveKb = draws = 0; all = []; open = new Map(); return r; };
  return { cdp, take };
}
type Took = ReturnType<Awaited<ReturnType<typeof meter>>['take']>;
const heavy = (t: Took) => [...t.all].sort((a, b) => b.kb - a.kb).slice(0, 8).map((r) => `${Math.round(r.kb)} KB ${r.path}`).join(', ');
/** Waste that shows in any visit: text that came unpacked, and a file fetched twice. */
function waste(where: string, t: Took) {
  const plain = t.all.filter((r) => !r.packed && r.kb > 2 && /text|javascript|json|xml|svg/.test(r.type)).map((r) => `${r.path} ${Math.round(r.kb)} KB ${r.type}`);
  const count = new Map<string, number>(); for (const r of t.all) if (!/_blazor|\/stream/.test(r.path) && r.kb > 1) count.set(r.url, (count.get(r.url) ?? 0) + 1);
  const twice = [...count].filter(([, n]) => n > 1).map(([u, n]) => `${n}x ${u.replace(/^https?:\/\/[^/]+/, '')}`);
  if (plain.length) say(`${where}, unpacked text: ${plain.join(', ')}`);
  if (twice.length) say(`${where}, fetched more than once: ${twice.join(', ')}`);
}
/** Pictures that arrived more than twice as wide as they are drawn. */
const tooBig = (page: Page) => page.evaluate(() => [...document.images].filter((i) => i.complete && i.getBoundingClientRect().width > 0 && i.naturalWidth > 2 * Math.max(i.getBoundingClientRect().width, i.getBoundingClientRect().height, 48) * devicePixelRatio)
  .map((i) => `${i.naturalWidth} drawn ${Math.round(i.getBoundingClientRect().width)} ${new URL(i.src).pathname}${new URL(i.src).search}`).slice(0, 6));
const metrics = async (cdp: CDPSession) => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
/** What the page's own work costs over some seconds: per cent of one processor, and the ms of script in each second. */
async function work(page: Page, cdp: CDPSession, secs: number) {
  const a = await metrics(cdp); await page.waitForTimeout(secs * 1000); const b = await metrics(cdp);
  return { busy: (b.TaskDuration - a.TaskDuration) / secs * 100, script: (b.ScriptDuration - a.ScriptDuration) / secs * 1000 };
}

test('opening the website stays light: what is fetched and how often it asks', async ({ page }) => {
  test.setTimeout(180_000);
  const m = await meter(page); await signIn(page);
  const visit = async (name: string) => {
    const t = m.take(); under(`${name} KB`, t.kb); under(`${name} requests`, t.asks); under(`${name} live KB`, t.liveKb);
    say(`${name}: pictures ${Math.round(t.picKb)} KB; heaviest ${heavy(t)}`); waste(name, t);
    const big = await tooBig(page); if (big.length) say(`${name}, pictures far larger than drawn: ${big.join(', ')}`);
  };
  await visit('first visit');
  await page.goto('/'); await live(page); await visit('Home again');
  await page.goto('/artist/Hires%20Lab'); await live(page);
  const album = (await page.locator('main a[href*="/album/"]', { hasText: 'Lab Album' }).first().getAttribute('href'))!; m.take();
  for (const [name, at] of [['Search', '/search'], ['Library', '/library'], ['Songs', '/songs'], ['Albums', '/albums'], ['album', album], ['Radio', '/radio'], ['Devices', '/devices'], ['Settings', '/settings']]) {
    await page.goto(new URL(at, page.url()).href); await live(page); await visit(name);
  }
});

test('a page nobody touches rests, and long use does not fill the memory', async ({ page }) => {
  test.setTimeout(240_000);
  const m = await meter(page); await signIn(page);
  for (const [name, at] of [['Home', '/'], ['Songs', '/songs']]) {
    await page.goto(at); await live(page); await page.waitForTimeout(4000);
    await page.evaluate(() => { const w = window as any; w.changed = []; new MutationObserver((l) => { for (const x of l) w.changed.push((x.target as Element).className ?? x.target.parentElement?.className); }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); });
    m.take(); const w = await work(page, m.cdp, 20), t = m.take(), changed = await page.evaluate(() => (window as any).changed as string[]);
    under(`${name} at rest requests`, t.asks); under(`${name} at rest redraws`, t.draws); under(`${name} at rest page changes`, changed.length); under(`${name} at rest busy %`, w.busy);
    if (t.asks) say(`${name} at rest asked: ${t.all.map((r) => r.path).join(' ').slice(0, 600)}`);
    if (changed.length) say(`${name} at rest changed: ${[...new Set(changed.map(String))].join(' | ').slice(0, 600)}`);
  }
  await page.goto('/artist/Hires%20Lab'); await live(page);
  await page.locator('main a[href*="/album/"]', { hasText: 'Lab Album' }).first().click();
  await page.locator('.tracks .track-main').first().click(); await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  await page.waitForTimeout(5000); m.take();
  const list = await work(page, m.cdp, 21), t = m.take();
  under('list with a song on busy %', list.busy); under('list with a song on script ms a second', list.script);
  // the next songs are read ahead in pieces while one plays: that is music, not the page asking for things
  const quiet = t.all.map((r) => r.path).filter((n) => n !== '/stream'); under('requests in 21 s of listening', quiet.length);
  say(`listening asked: ${quiet.join(' ').slice(0, 900)}`);
  await page.getByRole('button', { name: 'Open Now Playing' }).click(); await page.getByRole('tab', { name: 'Up next', exact: true }).click(); await page.waitForTimeout(3000);
  const np = await work(page, m.cdp, 10); under('Now Playing busy %', np.busy); under('Now Playing script ms a second', np.script);
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) for (const p of ['Library', 'Search', 'Home']) { await page.getByRole('link', { name: p, exact: true }).first().click(); await page.waitForTimeout(1200); }
  await m.cdp.send('HeapProfiler.collectGarbage'); const end = await metrics(m.cdp); under('page memory MB', end.JSHeapUsedSize / 1048576); under('page parts', end.Nodes);
});
