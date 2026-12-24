// Listens to REAL stations through the real web player and counts every moment without sound (2c9): the test stations of 1z-radio-drops.spec break on purpose,
// this says whether a station that is fine stays on. A FLACie of its own on the mock's library; the only thing asked outside is the public station directory and the stations.
//   node radio-real.mjs [--secs 300] ["KISS DANCE (UK)" ["KISS (UK)"]]     (at most two at once: the mock has two people)
// Needs a published server in ../../tests/web-smoke/.pub-smoke (check.mjs --here makes it) and web-smoke's node_modules (or WEB_SMOKE_MODULES pointing at a folder that has them).
import { spawn } from 'node:child_process'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { freePort, sl } from './radio-lab.mjs'; import { requireMock } from './require-mock.mjs';
const SMOKE = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../tests/web-smoke');
const { chromium } = createRequire(path.join(process.env.WEB_SMOKE_MODULES || SMOKE, 'x.js'))('@playwright/test');
const args = process.argv.slice(2), i = args.indexOf('--secs'), secs = i >= 0 ? Number(args.splice(i, 2)[1]) : 300, stations = args.length ? args.slice(0, 2) : ['KISS DANCE (UK)', 'KISS (UK)'];
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-real-')), mockPort = await freePort(), webPort = await freePort(), mock = `http://127.0.0.1:${mockPort}`, web = `http://127.0.0.1:${webPort}`, said = [];
const up = async (u) => { for (let n = 0; n < 150; n++) { try { if ((await fetch(u)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + u); };
const kids = [spawn('node', ['mock-jellyfin.mjs'], { cwd: SMOKE, stdio: 'ignore', env: { ...process.env, PORT: String(mockPort) } })]; let browser, bad = 0;
try {
  await up(mock + '/System/Info/Public'); await requireMock(mock);
  const server = spawn('dotnet', ['FLACie.Server.dll'], { cwd: process.env.LISTEN_PUB || path.join(SMOKE, '.pub-smoke'), stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ASPNETCORE_URLS: web, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock,
    FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50' } }); kids.push(server);
  server.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (/^\s+Radio:/.test(l)) said.push(`${new Date().toISOString().slice(11, 19)} ${l.trim()}`); });
  await up(web + '/healthz'); browser = await chromium.launch({ args: ['--autoplay-policy=document-user-activation-required'] });
  const results = await Promise.all(stations.map((name, n) => listen(name, ['tester', 'listener'][n]).catch((e) => ({ name, sum: Infinity, line: `${name}: ${String(e.message).split('\n')[0]}` }))));
  for (const r of results) { console.log(r.line); if (r.sum > 0) bad = 1; }
  console.log(said.length ? 'the server said:\n' + said.join('\n') : 'the server said nothing about the radio');
} finally { await browser?.close(); for (const k of kids) k.kill('SIGKILL'); await sl(300); fs.rmSync(data, { recursive: true, force: true }); }
process.exit(bad);

async function listen(name, user) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', baseURL: web })).newPage();
  await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; window.__played = new Set(); HTMLMediaElement.prototype.play = function () { window.__played.add(this); return play.call(this); };
    // who stops it, with the lines that did
    window.__told = []; const tell = (w) => window.__told.push(`${new Date().toISOString().slice(11, 19)} ${w}`), short = () => new Error().stack.split('\n').slice(3, 8).map((l) => l.trim().replace(/https?:\/\/[^/]+/, '')).join(' < ');
    const pause = HTMLMediaElement.prototype.pause; HTMLMediaElement.prototype.pause = function () { if (!this.paused) tell('pause() ' + short()); return pause.call(this); };
    const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(v) { if (this.currentSrc.includes('/radio/live/')) tell(`src = ${String(v).slice(-80)} ` + short()); d.set.call(this, v); } });
    for (const e of ['error', 'ended', 'stalled', 'waiting', 'emptied', 'abort']) document.addEventListener(e, (x) => x.target instanceof HTMLMediaElement && tell(e + (x.target.error ? ' ' + x.target.error.message : '')), true); });
  const notes = []; const note = (w) => notes.push(`${new Date().toISOString().slice(11, 19)} ${w}`);
  page.on('framenavigated', (f) => f === page.mainFrame() && note('page: ' + f.url())); page.on('console', (m) => /error|warning/.test(m.type()) && note('console: ' + m.text().slice(0, 200))); page.on('requestfailed', (q) => /radio|_blazor/.test(q.url()) && note(`failed: ${q.url().replace(web, '').slice(0, 90)} ${q.failure()?.errorText}`)); page.on('websocket', (ws) => ws.on('close', () => note('live link closed')));
  await page.goto('/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill(user); await page.locator('#password').fill('pw');
  await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await page.waitForLoadState('load'); await sl(1500);
  await page.goto('/radio'); await sl(1000); await page.locator('input.radio-find').fill(name);
  const play = page.getByRole('button', { name: 'Play ' + name, exact: true }).first(); await play.waitFor({ timeout: 30_000 }); await play.click();
  const look = () => page.evaluate(() => { const live = (x) => /\/api\/radio\/live\//.test(x.currentSrc), all = [...window.__played], a = all.filter((x) => !x.paused && !x.muted).pop() ?? all.filter(live).pop();
    return { over: !!a && !live(a), src: a?.currentSrc, at: a?.currentTime ?? -1, quiet: !a || a.paused || a.muted || a.playbackRate < 0.5, ahead: a?.buffered.length ? a.buffered.end(a.buffered.length - 1) - a.currentTime : 0 }; });
  const asked = Date.now(); while ((await look()).at < 0.5) { if (Date.now() - asked > 40_000) throw new Error('no sound within 40 s'); await sl(100); }
  const first = (Date.now() - asked) / 1000, t0 = Date.now(), gaps = []; let last = await look(), since = 0, sum = 0, least = Infinity, over = 0; const breaks = [];
  while (Date.now() - t0 < secs * 1000) {
    await sl(150); const s = await look(), now = Date.now(); if (now - t0 > 10_000) least = Math.min(least, s.ahead);
    if (s.quiet || (s.at === last.at && s.src === last.src)) since ||= now; else if (since) { if (now - since > 500) { gaps.push(`${((now - since) / 1000).toFixed(1)} s at ${((since - t0) / 1000).toFixed(0)} s`); sum += now - since; } since = 0; }
    // a song of one's own over the station's adverts is sound too (and the station has to come back after it)
    if (s.over && !over) over = now; else if (!s.over && over && !s.quiet) { breaks.push(`${((now - over) / 1000).toFixed(0)} s at ${((over - t0) / 1000).toFixed(0)} s`); over = 0; }
    last = s;
  }
  if (over) breaks.push(`since ${((over - t0) / 1000).toFixed(0)} s, still on`);
  if (since && Date.now() - since > 500) { gaps.push(`never came back after ${((since - t0) / 1000).toFixed(0)} s`); sum = Infinity; }
  if (sum || breaks.length) console.log(`${name}, what happened:\n  ` + [...notes, ...(await page.evaluate(() => window.__told).catch(() => []))].sort().slice(-25).join('\n  '), '\n  on the page: ' + (await page.locator('.np-bar, .bar, footer').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200));
  return { name, sum, line: `${name}: ${secs} s listened, first sound after ${first.toFixed(1)} s, ${(sum / 1000).toFixed(1)} s of silence [${gaps.join(', ')}], own songs over adverts [${breaks.join(', ')}], never less than ${least.toFixed(1)} s unpacked ahead (what else has arrived the browser doesn't tell)` };
}
