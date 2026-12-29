// Stations whose line stops again and again, all at once against one FLACie, and a listener on each that only counts (4t6): how many seconds of sound it has in hand,
// second by second, and when it would have run dry. No browser and no phone: what the server hands on is the most either can play. About two minutes.
//   node tools/loadtest/radio-cycles.mjs [--secs 125] [--every 30] [--only burst 2] [--app tests/web-smoke/.pub-smoke]
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Station, PER, freePort, sl } from './radio-lab.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), smoke = path.join(here, '../../tests/web-smoke'), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SECS = Number(arg('secs', 125)), EVERY = Number(arg('every', 30)), only = arg('only', ''), app = path.resolve(arg('app', path.join(smoke, '.pub-smoke')));
// as the web's player: it plays with this many seconds banked, and banks them again once it has run dry
const BANK = 4;
const CASES = [
  ['nothing goes wrong', 10, () => { }],
  ['hangs up, burst 10', 10, (s) => s.hangUp()], ['hangs up, burst 2', 2, (s) => s.hangUp()], ['hangs up, burst 0', 0, (s) => s.hangUp()],
  ['freezes, burst 10', 10, (s) => s.freeze()], ['freezes, burst 2', 2, (s) => s.freeze()], ['freezes, burst 0', 0, (s) => s.freeze()],
  ['holds 4 s back, burst 10', 10, (s) => s.hold(4)], ['holds 4 s back, burst 2', 2, (s) => s.hold(4)], ['stands still 4 s', 10, (s) => s.still(4)],
  ['each line lives 30 s, burst 10', 10, () => { }, 30], ['each line lives 30 s, burst 0', 0, () => { }, 30],
].filter(([n]) => n.includes(only));
const kids = [], up = async (u) => { for (let i = 0; i < 300; i++) { try { if ((await fetch(u)).ok) return; } catch { } await sl(200); } throw new Error('did not start: ' + u); };
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'flacie-cycles-')), stations = [];
try {
  let sound; for (const [name, burst, , lives = 0] of CASES) { const s = new Station('ffmpeg', 'GB', [name], sound); sound = s.sound; s.burst = burst; s.answerIn = 300; s.lives = lives; await s.open(); stations.push(s); }
  const dir = await freePort(), mock = await freePort(), web = await freePort(), JF = `http://127.0.0.1:${mock}`, base = `http://127.0.0.1:${web}`;
  const list = CASES.map(([name], i) => ({ stationuuid: `cycle-${i}`, name, url_resolved: `http://127.0.0.1:${stations[i].port}/live`, favicon: '', tags: 'dance', country: 'United Kingdom', countrycode: 'GB', language: 'english', codec: 'MP3', bitrate: 128, votes: 900 - i, lastcheckok: 1 }));
  const book = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(q.url.includes('/stations/') ? JSON.stringify(list) : '[]'); }).listen(dir, '127.0.0.1');
  kids.push(spawn(process.execPath, ['mock-jellyfin.mjs'], { cwd: smoke, windowsHide: true, stdio: 'ignore', env: { ...process.env, PORT: String(mock) } })); await up(JF + '/__mock');
  kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: app, windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: base, FLACIE_JELLYFIN_URL: JF, FLACIE_JELLYFIN_INTERNAL_URL: JF, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RATE_SCALE: '50', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${dir}` } })); await up(base + '/healthz');
  const who = await (await fetch(`${JF}/Users/AuthenticateByName`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ Username: 'tester', Pw: 'pw' }) })).json(), headers = { 'X-Emby-Token': who.AccessToken };
  const seen = await fetch(`${base}/api/radio/live?country=GB`, { headers }); if (!seen.ok) throw new Error('the list of stations: ' + seen.status);
  // a PC with too much to do holds the pretend stations up as well: said, for such a run proves nothing
  let beat = Date.now(), late = 0; setInterval(() => { late = Math.max(late, Date.now() - beat - 50); beat = Date.now(); }, 50);
  const out = await Promise.all(CASES.map(async ([name, , wrong], i) => {
    const s = stations[i], stop = new AbortController(); let got = 0, times = 0, dry = 0, dryAt = 0, ended = ''; const hand = [];
    const r = await fetch(`${base}/api/radio/live/cycle-${i}?p=cycle${i}`, { headers, signal: stop.signal }); if (!r.ok) return `${name}: ${r.status}`;
    void (async () => { try { for await (const b of r.body) { got += b.length; } ended = 'the answer ended'; } catch (e) { if (!stop.signal.aborted) ended = String(e); } })();
    while (got < BANK * PER) await sl(20);
    const no = s.every(EVERY, () => wrong(s)), from = Date.now(); let last = from, played = 0, bank = false;
    while (Date.now() - from < SECS * 1000) {
      await sl(50); const now = Date.now(), want = (now - last) / 1000, ahead = got / PER - played; last = now;
      if (bank && ahead >= BANK) bank = false; if (!bank && ahead < want) { bank = true; times++; dryAt ||= (now - from) / 1000; }
      if (bank) dry += want; else played += want;
      if (hand.length < (now - from) / 10_000) hand.push((got / PER - played).toFixed(1));
    }
    no(); stop.abort();
    return `${name}: ${dry.toFixed(1)} s of silence${times ? ` in ${times}, the first at ${dryAt.toFixed(0)} s` : ''}; in hand every ten seconds: ${hand.join(' ')}; asked ${s.joins} times${ended ? '; ' + ended : ''}`;
  }));
  console.log(out.join('\n')); console.log(`this program itself was held up for ${(late / 1000).toFixed(1)} s at most${late > 1000 ? ': THIS PC WAS TOO BUSY, run it again' : ''}`); book.close();
  const log = path.join(data, 'radio-log.txt'); if (process.argv.includes('--log') && fs.existsSync(log)) console.log(fs.readFileSync(log, 'utf8'));
} finally { for (const s of stations) s.close(); for (const k of kids) { const gone = new Promise((r) => k.once('exit', r)); k.kill('SIGKILL'); await gone; } fs.rmSync(data, { recursive: true, force: true }); }
process.exit(0);
