// What scrolling the whole of Home costs on a phone, two builds of FLACie Web in turns (4g9). The same two seconds from the top are not the same work: a Home
// with a shorter top reaches its rows of covers sooner (24 Dec: "a third worse", and it was two rows further). So: from the top to the very foot, both.
//   node ipodsync/tools/perf/home-scroll.mjs --a <old publish folder> --b <new> [--rounds 5] [--page album|artist]   (4e9: that page opened by a press on its card, then scrolled)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const web = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/web-smoke'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const { chromium } = createRequire(path.join(web, 'package.json'))('@playwright/test'), rounds = +arg('rounds', '5'), kids = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'home-scroll-'));
process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { } });
const free = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); }), mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const up = async (u) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await new Promise((r) => setTimeout(r, 150)); } throw new Error(`${u} did not start`); };
const M = await free(), mock = `http://127.0.0.1:${M}`; kids.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: web, env: { ...process.env, PORT: String(M) }, stdio: 'ignore' })); await up(`${mock}/__mock`);
const browser = await chromium.launch(), sides = await Promise.all(['a', 'b'].map(async (k) => {
  const W = await free(), base = `http://127.0.0.1:${W}`; kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.resolve(arg(k)), stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: path.join(tmp, k), FLACIE_WEB_PLAYLISTS: path.join(tmp, k + 'p') } }));
  await up(`${base}/healthz`); const page = await (await browser.newContext({ baseURL: base, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })).newPage();
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable'); return { k, page, cdp, got: [] };
}));
const work = async (s) => (await s.cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value * 1000;
for (let r = -1; r < rounds; r++) for (const s of r % 2 ? sides : [...sides].reverse()) {
  let opened = 0; const kind = arg('page', '');
  if (kind) {
    await s.page.goto(`/${kind}s`); const card = s.page.locator(`main.content a[href*="/${kind}/"]`).first(); await card.waitFor(); await s.page.waitForTimeout(1200); const c0 = await work(s); await card.click(); await s.page.locator('main.content .detail-head h1, main.content .detail-head h2').first().waitFor(); await s.page.waitForTimeout(900); opened = await work(s) - c0;
  } else { await s.page.goto('/'); await s.page.locator('.shelf').first().waitFor(); await s.page.waitForTimeout(2500); }
  const c = await work(s), o = await s.page.evaluate(() => new Promise((ok) => { let was = performance.now(), n = 0, late = 0, y = -1; const from = was, go = (t) => { n++; if (t - was > 25) late++; was = t; if (scrollY === y) return ok({ px: y + innerHeight, frames: n, late, ms: t - from, shelves: document.querySelectorAll('.shelf').length }); y = scrollY; scrollBy(0, 24); requestAnimationFrame(go); }; requestAnimationFrame(go); }));
  if (r >= 0) s.got.push({ ...o, opened, work: await work(s) - c });
}
for (const s of sides) { const f = (g) => mid(s.got.map(g)); console.log(`${s.k}: ${f((x) => x.px)} px, ${f((x) => x.shelves)} rows, ${f((x) => x.work).toFixed(0)} ms of work for the whole page (${s.got.map((x) => x.work.toFixed(0)).join(', ')}), ${f((x) => x.work / x.frames).toFixed(2)} ms a frame, late frames ${f((x) => x.late / x.frames * 100).toFixed(1)} %${arg('page', '') ? `, opening ${f((x) => x.opened).toFixed(0)} ms of work (${s.got.map((x) => x.opened.toFixed(0)).join(', ')})` : ''}`); }
await browser.close(); process.exit(0);
