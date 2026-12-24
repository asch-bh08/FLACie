// Is Retro as quick as it was? Two builds of FLACie Web side by side against the mock library, taking turns, so a busy computer hits both alike (3t9 part 8).
//   node ipodsync/tools/perf/retro-speed.mjs --a <old .pub-smoke> --b <new .pub-smoke> [--model classic6] [--rounds 5]
// Prints for each: ms from the address to the first menu (page already in the browser's cache), and for 60 steps of the wheel in a long list the script and
// layout time per step (CDP, so it does not depend on how fast this screen draws).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), web = path.join(here, '../../tests/web-smoke'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const { chromium } = createRequire(path.join(web, 'package.json'))('@playwright/test'), model = arg('model', 'classic6'), rounds = +arg('rounds', '5');
const free = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const kids = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'retro-speed-')); process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });
const up = async (u) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(u)).ok) return; } catch { } await new Promise((r) => setTimeout(r, 150)); } throw new Error(`${u} did not start`); };
const M = await free(), mock = `http://127.0.0.1:${M}`; kids.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: web, env: { ...process.env, PORT: String(M) }, stdio: 'ignore' })); await up(`${mock}/__mock`);
const browser = await chromium.launch(), mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const sides = await Promise.all(['a', 'b'].map(async (k) => {
  const W = await free(), base = `http://127.0.0.1:${W}`;
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.resolve(arg(k)), stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: path.join(tmp, k), FLACIE_WEB_PLAYLISTS: 'off', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:9', FLACIE_RATE_SCALE: '50' } }));
  await up(`${base}/healthz`); const page = await (await browser.newContext({ baseURL: base, viewport: { width: 1366, height: 768 } })).newPage();
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw'); await page.locator('#jf-form button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.evaluate((m) => localStorage.setItem('flacie.ipod', JSON.stringify({ model: m, look: 1, scene: 0 })), model);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Performance.enable'); return { k, page, cdp, open: [], step: [] };
}));
const cpu = async (s) => { const m = Object.fromEntries((await s.cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return (m.ScriptDuration + m.LayoutDuration + m.RecalcStyleDuration) * 1000; };
for (let r = -1; r < rounds; r++) for (const s of r % 2 ? sides : [...sides].reverse()) {   // (round -1 warms both up)
  const t = Date.now(); await s.page.goto('/retro'); await s.page.getByTestId('ipod-list').waitFor(); const open = Date.now() - t;
  await s.page.getByTestId('ipod-keys').focus(); await s.page.waitForTimeout(700);
  const at = async () => ((await s.page.locator('[data-testid=ipod-row].sel .lcd-label').first().textContent()) ?? '').trim();
  for (const name of ['Music', 'Songs']) { for (let i = 0; i < 14 && !(await at()).startsWith(name); i++) { await s.page.keyboard.press('ArrowDown'); await s.page.waitForTimeout(60); } await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(500); }
  const c = await cpu(s); for (let i = 0; i < 60; i++) { await s.page.keyboard.press('ArrowDown'); await s.page.waitForTimeout(16); } await s.page.waitForTimeout(300); const step = (await cpu(s) - c) / 60;
  if (r >= 0) { s.open.push(open); s.step.push(step); }
}
for (const s of sides) console.log(`${s.k}: opens in ${mid(s.open)} ms (${s.open.join(', ')}), a step of the wheel ${mid(s.step).toFixed(2)} ms of work (${s.step.map((x) => x.toFixed(2)).join(', ')})`);
await browser.close(); process.exit(0);
