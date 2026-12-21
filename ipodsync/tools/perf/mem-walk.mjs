// Web memory over a long session (owner, 21 Dec, 3o9: "…"). Signs in to a
// local test server (never the real one), then for --minutes hops between every page and opens the pop-ups, playing a song, and every
// --every seconds forces a garbage collection and records the JS heap, the DOM node count and the event listeners. One line at the end:
//   mem: start X MB, end Y MB, growth Z MB/hour, nodes A -> B, listeners C -> D
//   node tools/perf/mem-walk.mjs --url http://127.0.0.1:5302 --minutes 20 --every 60
import { chromium } from '@playwright/test';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('url', 'http://127.0.0.1:5302'), MIN = Number(arg('minutes', 20)), EVERY = Number(arg('every', 60));
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL)) { console.log('mem: FAILED local test servers only'); process.exit(1); }
const browser = await chromium.launch({ args: ['--js-flags=--expose-gc', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const cdp = await page.context().newCDPSession(page);
await page.goto(URL + '/login');
await page.locator('#jf-form summary').click();
await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');   // the mock server's own test login
await page.locator('#jf-form button[type="submit"]').click();
await page.waitForURL(u => !u.pathname.startsWith('/login')); await page.waitForTimeout(3000);
for (const w of ['Done', 'Got it']) { const b = page.getByRole('button', { name: w }); if (await b.count()) await b.first().click().catch(() => {}); }
const sample = async () => {
  await page.evaluate(() => window.gc && window.gc());
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  const dom = await cdp.send('Memory.getDOMCounters');
  return { mb: usedSize / 1048576, nodes: dom.nodes, listeners: dom.jsEventListeners };
};
const pages = ['/', '/library', '/search', '/devices', '/settings', '/songs', '/albums', '/artists', '/radio', '/favorites'];
const pops = ['Equaliser', 'Sound options', 'DJ', 'More options', 'Account'];
const samples = [await sample()]; const t0 = Date.now(); let next = t0 + EVERY * 1000, i = 0, errors = 0;
page.on('pageerror', () => errors++);
await page.goto(URL + '/songs'); await page.locator('button[aria-label^="Play "]').first().click().catch(() => {});
while (Date.now() - t0 < MIN * 60000) {
  const p = pages[i++ % pages.length];
  await page.locator(`nav a[href="${p}"]`).first().click().catch(() => page.goto(URL + p));
  await page.waitForTimeout(1200);
  if (i % 3 === 0) { await page.getByRole('button', { name: 'Open Now Playing' }).first().click().catch(() => {}); await page.waitForTimeout(800);
    const n = pops[i % pops.length]; await page.locator(`button[aria-label^="${n}"]:visible`).first().click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(700); await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.waitForTimeout(400); }
  if (Date.now() >= next) { samples.push(await sample()); next += EVERY * 1000; }
}
samples.push(await sample());
const a = samples[1] ?? samples[0], b = samples.at(-1), hours = (Date.now() - t0) / 3600000;
console.log(samples.map(s => s.mb.toFixed(1)).join(' '));
console.log(`mem: start ${a.mb.toFixed(1)} MB, end ${b.mb.toFixed(1)} MB, growth ${((b.mb - a.mb) / hours).toFixed(1)} MB/hour, nodes ${a.nodes} -> ${b.nodes}, listeners ${a.listeners} -> ${b.listeners}, page errors ${errors}, ${i} hops`);
await browser.close();
