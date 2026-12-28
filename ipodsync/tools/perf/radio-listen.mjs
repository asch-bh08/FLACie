// A long listen to a real station in a real browser, through a FLACie on this computer (2c9, 1z8, 2a9, 1w7): where the sound stops, how much of it is
// in hand, how far behind the station's own stream it runs and which songs are shown. The library is the mock's; only the station is real.
//   node tools/perf/radio-listen.mjs --pub <folder with FLACie.Server.dll> [--station "KISS DANCE"] [--minutes 10] [--shot out.jpg]
//   --gate  exit 1 when the sound stopped for more than 2 s (5 s on the way back from adverts to a station that is asked anew), or a cover or name that was there stayed away for more than 10 s (the round before a release, 4u2)
//   --hold 120:5,240:8  freezes this FLACie at 120 s for 5 s and at 240 s for 8 s, as a tunnel does that holds the stream back (not on Windows)
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process';
import fs from 'node:fs'; import net from 'node:net'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { requireMock } from '../loadtest/require-mock.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), smoke = path.join(here, '..', '..', 'tests', 'web-smoke');
const { chromium } = createRequire(path.join(smoke, 'package.json'))('@playwright/test');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, sl = (ms) => new Promise((r) => setTimeout(r, ms));
const pub = path.resolve(arg('pub', path.join(smoke, '.pub-smoke'))), station = arg('station', 'KISS DANCE'), minutes = +arg('minutes', 10);
const port = () => new Promise((ok) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const M = await port(), W = await port(), mock = `http://127.0.0.1:${M}`, base = `http://127.0.0.1:${W}`, data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-listen-'));
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const start = (cmd, args, cwd, env) => kids.push(spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }));
const up = async (u) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + u); };
start(process.execPath, ['mock-jellyfin.mjs'], smoke, { PORT: String(M) }); await up(`${mock}/__mock`); await requireMock(mock, 'the mock library');
start('dotnet', ['FLACie.Server.dll'], pub, { ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Production', FLACIE_JELLYFIN_URL: mock, FLACIE_JELLYFIN_INTERNAL_URL: mock, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off' }); await up(`${base}/healthz`);
// what the server itself says about the station
let t0 = Date.now(), rest = ''; kids[0].stdout.resume(); kids[1].stdout.on('data', (d) => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const x of l) if (/^\s+Radio:/.test(x)) console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  server: ${x.trim().slice(7)}`); });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', timezoneId: 'Europe/London' });
page.setDefaultTimeout(30_000);
// (the player's own audio element is not on the page: remember each one that is told to play)
await page.addInitScript(() => { const play = HTMLMediaElement.prototype.play; window.__played = new Set(); HTMLMediaElement.prototype.play = function () { window.__played.add(this); return play.apply(this, arguments); }; });
await page.goto(base + '/login'); await page.locator('#jf-form summary').click(); await page.locator('#user').fill('tester'); await page.locator('#password').fill('pw');
await page.locator('#jf-form button[type="submit"]').click(); await page.waitForURL((u) => !u.pathname.startsWith('/login')); await sl(2500);
const done = page.locator('.admin-guide').getByRole('button', { name: 'Done' }); if (await done.isVisible()) await done.click();
await page.goto(`${base}/search?q=${encodeURIComponent(station)}`);
// (from the stations, not a song of that name: "Groove Salad" played nothing for half an hour, 25 Dec)
const play = page.locator('.sr-stations').getByRole('button', { name: new RegExp(`^Play ${station.replace(/[^\w ]/g, '.')}`, 'i') }).first();
try { await play.waitFor(); } catch { console.log('no such station found; buttons:', (await page.getByRole('button', { name: /^Play / }).evaluateAll((e) => e.map((x) => x.getAttribute('aria-label') ?? x.textContent.trim()))).slice(0, 12).join(' | ')); if (arg('shot')) await page.screenshot({ path: arg('shot'), type: 'jpeg', quality: 70 }); process.exit(1); }
console.log('station:', await play.getAttribute('aria-label')); await play.click(); t0 = Date.now();
const look = () => page.evaluate(() => { const a = [...(window.__played ?? [])].find((x) => /\/api\/radio\/live\//.test(x.currentSrc)); const b = document.querySelector('.player .bar-text');
  return { own: !!document.querySelector('.player .ad-break'), at: a?.currentTime ?? -1, ahead: a && a.buffered.length ? a.buffered.end(a.buffered.length - 1) - a.currentTime : 0, mute: !!a && (a.muted || a.playbackRate < 0.5), state: a?.readyState, text: b?.innerText.replace(/\s+/g, ' ').trim() ?? '',
    cover: [...document.querySelectorAll('.player img')].some((i) => i.complete && i.naturalWidth > 1 && i.getBoundingClientRect().width > 20) }; });
const away = { cover: { had: false, at: 0 }, name: { had: false, at: 0 } }, lost = [];
const holds = arg('hold', '').split(',').filter(Boolean).map((h) => h.split(':').map(Number)), server = kids[1];
for (const [at, secs] of holds) setTimeout(() => { console.log(`${String(at).padStart(4)} s  the server is frozen for ${secs} s`); server.kill('SIGSTOP'); setTimeout(() => server.kill('SIGCONT'), secs * 1000); }, at * 1000);
// The way back from an advert break to a station that has to be asked anew is a start, not a stop: it has a start's time (28 Dec: the mock's songs last 3 s, so a
// long break uses up every song there is and goes back while the adverts are still on; a real song lasts until the recording of the station takes over)
const START = 5000; let wasOwn = 0, fresh = false; const starts = [];
let last = null, since = 0, gaps = [], heard = null, least = 1e9, shown = '', songs = [], sum = 0, n = 0;
while (Date.now() - t0 < minutes * 60_000) {
  const s = await look(), now = Date.now(), sec = ((now - t0) / 1000).toFixed(0).padStart(4);
  if (last && heard === null && s.at > last.at && s.at > 0 && !s.mute) { heard = now - t0; console.log(`${sec} s  first sound after ${heard} ms`); }
  if (heard !== null) {
    const stuck = !s.own && (s.at === last.at || s.mute);   // (own songs in the station's advert break are sound too: the mock's have no covers and last 3 s)
    if (s.own) wasOwn = now;
    if (stuck && !since) { since = now; fresh = now - wasOwn < 3000; }
    if (!stuck && since) { if (now - since > 400) { (fresh ? starts : gaps).push([sec.trim(), now - since]); console.log(`${sec} s  ${fresh ? 'back on the station after' : 'silent for'} ${now - since} ms`); } since = 0; }
    if (now - t0 > heard + 5000) { least = Math.min(least, s.ahead); sum += s.ahead; n++; }
  }
  for (const [k, there] of [['cover', s.cover], ['name', !!s.text]]) {
    const a = away[k]; if (there || s.own) { a.had = true; a.at = 0; } else if (a.had) { if (!a.at) a.at = now; else if (a.at > 0 && now - a.at > 10_000) { a.at = -1; lost.push(`${k} gone at ${sec.trim()} s`); console.log(`${sec} s  the ${k} has been away for 10 s`); } }
  }
  if (s.text !== shown) { shown = s.text; songs.push(shown); console.log(`${sec} s  shown: ${shown}`); }
  last = s; await sl(200);
}
if (since) (fresh ? starts : gaps).push(['end', Date.now() - since]);
if (arg('shot')) await page.screenshot({ path: arg('shot'), type: 'jpeg', quality: 75 });
console.log(`\n${minutes} min: first sound ${heard ?? 'never'} ms, ${gaps.length} gaps (${gaps.reduce((x, g) => x + g[1], 0)} ms), sound in hand ${n ? (sum / n).toFixed(1) : '-'} s on average, ${least.toFixed(1)} s at least; played ${last.at.toFixed(0)} s`);
for (const f of fs.readdirSync(data).filter((x) => /radio-log/.test(x))) console.log(f + ':\n' + fs.readFileSync(path.join(data, f), 'utf8').trim().split('\n').slice(-12).join('\n'));
const slow = starts.filter((g) => g[1] > START), stops = gaps.filter((g) => g[1] > 2000), bad = [heard === null && 'no sound at all', stops.length && `${stops.length} stops of more than 2 s (${stops.map((g) => `${g[0]} s: ${g[1]} ms`).slice(0, 6).join(', ')})`, slow.length && `${slow.length} ways back from adverts of more than 5 s (${slow.map((g) => `${g[0]} s: ${g[1]} ms`).slice(0, 6).join(', ')})`, ...lost].filter(Boolean);
console.log(bad.length ? `FAILED: ${station}: ${bad.join('; ')}` : `radio: ${station}: ${minutes} min without a stop, the cover and the name stayed`);
await browser.close(); process.exit(process.argv.includes('--gate') && bad.length ? 1 : 0);
