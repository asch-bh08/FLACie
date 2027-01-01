// The sweep's phone checks on live radio (docs/audit-sweep-list-2026-12-19.md, section 1, rows S10-S13), on the emulator, with radio-android.mjs's pretend
// station (a library song A on air, then marked adverts that one of your songs covers, then song B) and a FLACie Web of this checkout (--pub, a
// dotnet publish of src/FLACie.Server; by default the web specs' .pub-smoke, else .pub-dj). What is checked is read off the phone's screen.
// Started by run-android.ps1 -Driver sweep-radio-android.mjs.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, adb, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot as shot0, openSongs, openSignIn } from './adbui.mjs';
// a screenshot that came back all black (the host GPU's screencap goes blank after a while; adbui only catches a tiny file): the emulator's own instead
const shot = (f) => { shot0(f); try { const c = JSON.parse(String(execFileSync('python', ['-I', path.join(path.dirname(fileURLToPath(import.meta.url)), 'sweep-pixels.py'), 'at', f, 100, 600, 540, 1200, 900, 1800]))); if (c.every((x) => x[0] + x[1] + x[2] === 0)) adb(['emu', 'screenrecord', 'screenshot', path.resolve(f)], { quiet: true, timeout: 30000 }); } catch { } };

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', ''));
const SHOTS = arg('shots', 'C:/wt/android-shots/sweep'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[sweep-radio]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 30 songs of 45 s, its shared profile naming the local FLACie Web
  // 1s7: one tune for every song (notes changing every quarter second, the same each run), so the station can play song A from partway through and
  // FLACie Web can find where by its sound
  const TUNE = (() => { const n = 8000 * 45, b = Buffer.alloc(n * 2); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let f = 440; for (let i = 0; i < n; i++) { if (i % 2000 === 0) f = 220 + Math.floor(rnd() * 24) * 40; b.writeInt16LE(Math.round(5000 * Math.sin(i * 2 * Math.PI * f / 8000)), i * 2); } return b; })();
  const tuneWav = path.join(here, 'radio-tune.wav');
  { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + TUNE.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(TUNE.length, 40); fs.writeFileSync(tuneWav, Buffer.concat([h, TUNE])); }
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '45', '--audio', tuneWav, '--audiofor', 'Song 4'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  await fetch(`${MOCK}/__lyrics?on=1`);   // 1s7: timed lyrics for every song (a line every 2.5 s from 0.5 s)
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. Kokoro's stand-in: every line is the same real clip, made as slowly as the real one
  const clip = fs.readFileSync(path.join(here, 'dj-voice-sample.mp3'));
  let said = 0;
  const spoken = [];   // what the DJ asked the voice to say (1t0: a short station name, not its 10-word title)
  const voice = http.createServer((req, res) => { if (req.url === '/healthz') { req.resume(); return res.end('ok'); } /* at once, as the real voice: FLACie Web waits 3 s for it */ let body = ''; req.on('data', (d) => body += d); req.on('end', () => setTimeout(() => { spoken.push(body.slice(0, 400)); said++; res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': clip.length }); res.end(clip); }, VOICE_MS)); }).listen(VOICE, '127.0.0.1');

  // the station directory and one station: "icy" names in the sound, as Bauer's send them. 8 s of sound at once (real stations send a burst), then live
  const STN = Number(arg('station', 5397 + Number(process.env.FLACIE_PORT_SHIFT || 0))), tunes = [];
  const list = [{ stationuuid: 'lab-ads', name: 'LAB DANCE UK: The biggest anthems 24/7 - London', url_resolved: `http://127.0.0.1:${STN}/live`, favicon: '', tags: 'dance', country: 'The United States Of America',
    countrycode: 'US', language: 'english', codec: 'MP3', bitrate: 128, votes: 900, lastcheckok: 1 }];
  const songs = await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=30`, { headers: { 'X-Emby-Token': 'mock-token' } })).json();
  const named = (i) => { const x = songs.Items[i]; return { title: x.Name, artist: (x.Artists ?? [x.AlbumArtist])[0] }; };
  const A = named(3), B = named(7); log('on air:', JSON.stringify(A), 'then adverts, then', JSON.stringify(B));
  const RATE = 16000;   // bytes a second: 8 kHz, 16 bit, one channel
  // on a thread of its own: this test stands still for seconds while it reads the phone, and FLACie Web takes 2.6 s without sound from a station as
  // a frozen line and joins it again (owner, 17 Dec, 1z8), which here would start the next turn of the station
  // the station's sound as MP3 at 128 kbps (16000 bytes a second), as a real one sends: a piece from its middle can still be decoded, so FLACie Web can
  // place it in the song (1s7). Turn one: song A's tune from 10 s in while A is on air, then a beeping tone; later turns: the tone alone
  const mp3Of = (secs, inA) => { const pcm = Buffer.alloc(8000 * 2 * secs);
    for (let sec = 1; sec <= secs; sec++) { const o = (sec - 1) * 16000;
      if (inA(sec)) { const at = ((10 + sec - 1) * 16000) % TUNE.length; TUNE.copy(pcm, o, at, Math.min(at + 16000, TUNE.length)); }
      else for (let i = 0; i < 4000; i++) pcm.writeInt16LE(Math.round(4000 * Math.sin(i * 2 * Math.PI * 330 / 8000)), o + i * 2); }
    return execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-f', 's16le', '-ar', '8000', '-ac', '1', '-i', 'pipe:0', '-ar', '44100', '-ac', '1', '-b:a', '128k', '-write_xing', '0', '-f', 'mp3', 'pipe:1'], { input: pcm, maxBuffer: 64 << 20 }); };
  const M1 = mp3Of(410, (sec) => sec <= 25), M2 = mp3Of(410, () => false);
  log('station sound:', M1.length, 'bytes of MP3 for', 410, 's');
  const station = new Worker(`const http = require('node:http'); const { parentPort, workerData } = require('node:worker_threads');
    const { STN, RATE, A, B, list } = workerData; let firstAt = 0; const M1 = Buffer.from(workerData.M1), M2 = Buffer.from(workerData.M2); let turns = 0;
    http.createServer((req, res) => {
    if (!req.url.startsWith('/live')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(list)); }
    const turn = ++turns; parentPort.postMessage({ at: Date.now(), turn, by: req.headers['user-agent'] ?? '?', range: req.headers['range'] ?? '' });
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'icy-metaint': String(RATE), 'icy-br': '128' });
    const h = Buffer.alloc(0), unusedWav = Buffer.alloc(44); unusedWav.write('RIFF', 0); unusedWav.writeUInt32LE(0x7ffffff0, 4); unusedWav.write('WAVEfmt ', 8); unusedWav.writeUInt32LE(16, 16); unusedWav.writeUInt16LE(1, 20); unusedWav.writeUInt16LE(1, 22); unusedWav.writeUInt32LE(8000, 24); unusedWav.writeUInt32LE(RATE, 28);
    unusedWav.writeUInt16LE(2, 32); unusedWav.writeUInt16LE(16, 34); unusedWav.write('data', 36); unusedWav.writeUInt32LE(0x7fffffd0, 40);
    let sec = 0, pending = h;
    if (turn === 1) firstAt = Date.now();
    // where the station is by the clock (a listener who comes back mid-break joins the break, as on a real station): the first one's seconds
    const at = () => turn === 1 ? sec : 8 + Math.floor((Date.now() - firstAt) / 1000);
    const said = () => at() <= 25 ? \`StreamTitle='\${A.artist} - \${A.title}';\` : at() <= 60 ? "StreamTitle='';adw_ad='true';" : \`StreamTitle='\${B.artist} - \${B.title}';\`;
    const one = () => { sec++; const src = turn === 1 ? M1 : M2, tone = Buffer.alloc(RATE); src.copy(tone, 0, Math.min((sec - 1) * RATE, src.length), Math.min(sec * RATE, src.length));
      pending = Buffer.concat([pending, tone]);
      while (pending.length >= RATE) { res.write(pending.subarray(0, RATE)); const t = Buffer.from(said()), n = Math.ceil(t.length / 16), m = Buffer.alloc(1 + n * 16); m[0] = n; t.copy(m, 1); res.write(m); pending = pending.subarray(RATE); } };
    for (let i = 0; i < 8; i++) one();
    const from = Date.now();   // by the clock: this process stands still while it reads the phone's screen
    const t = setInterval(() => { if (res.destroyed || sec > 400) { clearInterval(t); return res.end(); } while (sec < 8 + (Date.now() - from) / 1000) one(); }, 250); req.on('close', () => clearInterval(t));
    }).listen(STN, '127.0.0.1', () => parentPort.postMessage({ ready: true }));`, { eval: true, workerData: { STN, RATE, A, B, list, M1, M2 } });
  await new Promise((ok, no) => { station.on('message', (m) => { if (m.ready) return ok(); tunes.push(m.at); log('tuned in, time', m.turn, 'by', m.by, m.range); }); station.on('error', no); });
  kids.push({ kill: () => station.terminate() });

  // 3. FLACie Web with the DJ: Kokoro's voice (no Cloudflare), its own data folder
  const data = path.join(here, `.data-sweep${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.resolve(here, arg('pub', fs.existsSync(path.join(here, '..', '..', 'tests', 'web-smoke', '.pub-smoke')) ? '../../tests/web-smoke/.pub-smoke' : '.pub-dj')), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${STN}`, FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  ui = await openSignIn(ui);
  const field = ui?.find((n) => /EditText/.test(n.cls));
  // the field may hold a suggested address: cleared first, and typed again until it reads right (as v1-shots.mjs does)
  const addr = `http://10.0.2.2:${PORT}`;
  for (let i = 0; i < 4; i++) {
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    typeText(addr); await sleep(1000);
    if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === addr)) break;
  }
  key('KEYCODE_BACK'); await sleep(800);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  tapNode(find(ui, 'Sign in with Quick Connect'));
  await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  const step = (n) => { try { shot(path.join(SHOTS, `r-${n}.png`)); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  const snapAt = (n) => { const f = path.join(SHOTS, n + '.png'); try { shot(f); } catch { } return f; };
  const checks = []; const check = (name, pass, detail = '') => { checks.push(!!pass); console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? `  (${detail})` : ''}`); };
  const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
  const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 1900); if (n) { tapNode(n); return true; } return false; };
  const go = async (name) => { for (let i = 0; i < 6; i++) { if (tapNav(name)) { await sleep(1500); return true; } await sleep(700); } return false; };
  const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
  const nextBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
  const barBox = (u) => { const nx = nextBtn(u); if (!nx) return null; return (u.filter((x) => x.x1 <= nx.x1 && x.x2 >= nx.x2 && x.y1 <= nx.y1 && x.y2 >= nx.y2 && x.w > 700 && x.h < 400).sort((a, b) => a.h - b.h)[0]) ?? null; };
  const barTitle = (u, b) => u.filter((x) => x.text && x.y1 >= b.y1 && x.y2 <= b.y2 && x.x1 < b.cx && !/^(\d+:\d\d|Swipe the bar )/.test(x.text)).sort((a, c) => a.y1 - c.y1)[0];
  const desc = () => mediaSession().description ?? '';
  const STATION = /LAB DANCE/;
  // a fresh install's Home starts with the Welcome card and, for the server's admin, the Setting up card: both put away (Got it, Done) first
  const putAwayCards = async () => {
    for (let i = 0; i < 8; i++) {
      const u = await dumpSure();
      const g = u.find((x) => label(x) === 'Got it' && x.cy < 1900) ?? u.find((x) => label(x) === 'Done' && x.cy < 1900);
      if (g) { tapNode(g); await sleep(1200); continue; }
      if (!u.some((x) => /^(Welcome to FLACie|Setting up FLACie|FOR THE SERVER'S ADMIN)$/.test(label(x)))) break;
      sh('input swipe 540 1600 540 900 400'); await sleep(900);
    }
    for (let i = 0; i < 4; i++) { sh('input swipe 540 600 540 1700 300'); await sleep(400); }
    await sleep(800);
  };
  const playing = () => mediaSession().state === 3;
  await sleep(15000);
  // a song first: the bar for a song, to set the radio's bar beside (S13)
  await go('Library'); await openSongs();
  { const u = await dumpSure(); const r = u.filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1800)[1]; if (r) tapAt(500, r.cy); }
  for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(200);
  await sleep(2500);
  // (read again until the name is there: the hint "Swipe the bar" comes once, 1.5 s after the first bar, and lies over it for a few seconds, 31 Dec)
  let songBar = null; for (let i = 0; i < 12 && !songBar?.title; i++) { if (i) await sleep(800); const u = await dumpSure(); const b = barBox(u); if (b) { const t = barTitle(u, b); songBar = { h: b.h, title: t ? t.h : 0, text: t?.text }; } } snapAt('s13-song-bar');
  check('S13: the name of a song can be read in the bar', !!songBar?.title, JSON.stringify(songBar));
  log('song bar', JSON.stringify(songBar));
  // S20 (queue 1g0, 1g1, 1g3, 1f6, 1f8): Home, full width with no boxes: the dial with the song in its middle, then its name, ONE row of buttons
  // and a short list with Show more (here, with FLACie Web beside it and a song playing, the dial has its quick picks)
  { await go('Home'); await sleep(2500); await putAwayCards();
    let v = await dumpSure();
    // (4y8, 31 Dec: the name, then Shuffle and Show all on its line, then its first two songs; a pick of one song has no Show all. What plays is in the bar)
    const row = (u) => { const p = u.find((x) => label(x) === 'Shuffle' && x.cy < 1880), l = u.find((x) => /^Show all \d+$/.test(label(x)) && x.cy < 1880); return !p ? null : !l ? [p] : Math.abs(p.cy - l.cy) < 12 ? [p, l] : null; };
    const dial = v.some((x) => /^QUICK PICKS/i.test(label(x)) || /^Quick picks$/.test(label(x)));
    snapAt('s20-home-pick');
    const btns = row(v) ?? [];
    log('S20 Home:', v.map(label).filter(Boolean).slice(0, 40).join(' | '));
    check('S20: Home has the dial', dial);
    check('S20: under it, the pick\'s name with Shuffle (and Show all from three songs on), and nothing about what plays', btns.length > 0 && v.some((x) => /^(Playlist|Quick pick) · /.test(label(x))) && !v.some((x) => /^Playing now/i.test(label(x))), btns.map((b) => `${label(b)}@${b.cx},${b.cy}`).join(' | '));
    const by = btns[0]?.cy ?? 0, picks = v.find((x) => label(x) === 'Random picks');
    const rows = v.filter((x) => /Song \d+/.test(label(x)) && x.cy > by && x.cy < (picks?.cy ?? 1880) && x.w > 60);
    check('S20: ...then two short songs, then the row of picks', new Set(rows.map((r) => Math.round(r.cy / 100))).size <= 3 && rows.length > 0 && !!picks, `${rows.length} rows, picks at ${picks?.cy}`);
    const boxes = v.filter((x) => x.cy > by && x.cy < 1880 && x.w > 300 && x.x1 >= 30 && x.x2 <= 1050 && x.h > 600);
    check('S20: no inset box round the pick (the rows run the page\'s width)', rows.every((r) => r.x1 < 300) && boxes.length === 0, `rows from x ${rows.map((r) => r.x1).join(',')}; boxes ${boxes.length}`);
  }
  // the station, from Search (as radio-android.mjs)
  await go('Search');
  const sb = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
  const box = (sb ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (sb ?? []).find((x) => /EditText/.test(x.cls)); if (box) tapAt(box.cx, box.cy); await sleep(800);
  typeText('lab dance'); await sleep(1000); key('KEYCODE_BACK');
  const st = await waitUi((n) => n.some((x) => STATION.test(label(x)) && !/EditText/.test(x.cls)), 30000, 1500);
  if (!st) { check('the station is found', false); return finish(); }
  tapNode(st.filter((x) => STATION.test(label(x)) && !/EditText/.test(x.cls))[0]);
  const t0 = Date.now();
  // S11 (queue 2a8): left while one of your songs covers the adverts, Home's carry on is the STATION again
  let cover = null;
  while (Date.now() - t0 < 90000) { const d = desc(); if (d && !STATION.test(d) && !d.startsWith(A.title + ',') && !/^Ad break/.test(d) && Date.now() - t0 > 20000) { cover = d; break; } await sleep(500); }
  log('the song over the adverts:', cover);
  if (!cover) check('S11: one of your songs covers the adverts', false, desc());
  else {
    await sleep(2500); snapAt('s11-cover-song');
    sh(`am force-stop ${PKG}`); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(8000);
    await go('Home'); await sleep(2500);
    await putAwayCards();
    const u = await dumpSure(); snapAt('s11-home-carry-on');
    const words = u.filter((x) => x.text && x.y1 > 1700).map((x) => x.text);   // (Home shows what is picked, 4y8: the player bar carries on what played)
    const coverTitle = cover.split(',')[0];
    log('Home after the restart:', words.slice(0, 30).join(' | '));
    check('S11: back after leaving during the song over the adverts, the bar on Home carries on with the station', words.some((w) => STATION.test(w)) && !words.includes(coverTitle), `cover song ${coverTitle}; ${words.filter((w) => /Paused|Played last|LAB|Song/.test(w)).slice(0, 8).join(' | ')}`);
    // and Play there plays the station
    const w = await dumpSure();
    const play = w.find((x) => /^(Play|Pause)$/.test(x.desc || '') && x.cy > 1700); if (play) { tapNode(play); for (let i = 0; i < 40 && !playing(); i++) await sleep(250); await sleep(2500); }
    check('S11: ...and its Play plays the station', !!play && playing() && (STATION.test(desc()) || desc().startsWith(B.title + ',') || /^Ad break/.test(desc())), `${play ? 'Play tapped' : 'no Play in the bar'}; state ${mediaSession().state}; ${desc().slice(0, 80)}`);
    if (!playing()) { key('KEYCODE_MEDIA_PLAY'); for (let i = 0; i < 40 && !playing(); i++) await sleep(250); }
  }
  // song B named on the station (from a minute in), for the rest
  for (let i = 0; i < 120 && !(desc().startsWith(B.title + ',') && STATION.test(desc())); i++) { if (i % 15 === 14 && !playing()) key('KEYCODE_MEDIA_PLAY'); await sleep(1000); }
  log('now:', desc(), 'state', mediaSession().state);
  check('the song after the adverts (B) is on air', desc().startsWith(B.title + ','), desc().slice(0, 80));
  await sleep(2500);
  // S13 (queue 1z4): the bar on radio is the bar for a song: the same height, the name on one line, a cover (see the shot)
  { const u = await dumpSure(); const b = barBox(u); snapAt('s13-radio-bar');
    const t = b ? barTitle(u, b) : null;
    log('radio bar', JSON.stringify(b && { h: b.h, title: t?.h, text: t?.text }));
    check('S13: on radio the bar is as tall as for a song', !!b && !!songBar && Math.abs(b.h - songBar.h) <= 6, `${b?.h} vs ${songBar?.h}`);
    check('S13: ...with the song on air named on one line', !!t && t.text === B.title && t.h <= songBar.title * 1.3 + 2, t ? `"${t.text}" ${t.h} px (a song's ${songBar?.title})` : 'no name');
    const under = b ? u.filter((n) => n.y1 >= b.y1 && n.y2 <= b.y2 && (n.text ?? '').startsWith(B.artist)).length : 0;
    check('S13: ...and under it the artist and the station, not the song again', under > 0, b ? u.filter((n) => n.y1 >= b.y1 && n.y2 <= b.y2 && n.text).map((n) => n.text).join(' | ') : 'no bar'); }
  // S12 (queue 1x5): Now Playing opens on the song on air, its name there from the first look (not the station's, then the song's)
  { const u = await dumpSure(); const b = barBox(u); if (b) tapAt(420, b.cy);
    const seen = []; const tA = Date.now();
    for (let i = 0; i < 6; i++) { const v = dump() || []; if (isNp(v) || v.some((x) => x.text === B.title && x.cy < 1500)) { const big = v.filter((x) => x.text && x.cy > 200 && x.cy < 1700).sort((a, c) => c.h - a.h)[0]; seen.push({ at: Date.now() - tA, big: big?.text, h: big?.h, song: v.some((x) => x.text === B.title && x.cy < 1800) }); } if (seen.length >= 3) break; await sleep(150); }
    snapAt('s12-radio-np');
    log('S12 Now Playing, first reads:', JSON.stringify(seen));
    check('S12: radio Now Playing opens with the song on air named', seen.length > 0 && seen[0].song, JSON.stringify(seen[0]));
    check('S12: ...and the station is never its big title', seen.length > 0 && seen.every((s) => !STATION.test(s.big ?? '')), seen.map((s) => s.big).join(' | ')); }
  // S10 (queue 1t9): Add to playlist on radio is for the SONG on air, and a new playlist made there has that song
  { let u = await dumpSure();
    let add = u.find((x) => /^Add to playlist/.test(label(x)));
    if (!add) { const more = u.find((x) => /^More( options)?$/.test(label(x))); if (more) { tapNode(more); await sleep(1500); u = await dumpSure(); add = u.find((x) => /^Add to playlist/.test(label(x))); } }
    if (!add) check('S10: Add to playlist in Now Playing', false, u.map(label).filter(Boolean).slice(0, 30).join(' | '));
    else {
      tapNode(add); await sleep(1500); u = await dumpSure(); snapAt('s10-add-to-playlist');
      const head = u.find((x) => label(x) === 'Add to playlist');
      const sheet = u.filter((x) => !head || x.cy >= head.cy).map(label).filter(Boolean);
      check('S10: on radio, Add to playlist is for the song on air', sheet.includes(B.title) && !sheet.some((w) => STATION.test(w)) && sheet.some((w) => /^New playlist/.test(w)), sheet.slice(0, 14).join(' | '));
      const np = u.find((x) => /^New playlist/.test(label(x)));
      if (np) { tapNode(np); await sleep(1200); typeText('SweepS10'); await sleep(800);
        const v = await dumpSure(); const c = v.find((x) => label(x) === 'Create'); if (c) tapNode(c);
        // what it holds is asked of the account on the server: the short "Added ..." message can be gone before a slow phone's screen is read (31 Dec)
        let list; for (let k = 0; k < 40 && !list?.Ids.length; k++) { await sleep(500); list = (await (await fetch(`${MOCK}/__playlists`)).json()).find((x) => /SweepS10/i.test(x.Name)); }
        snapAt('s10-added'); const has = (list?.Ids ?? []).map((id) => songs.Items.find((x) => x.Id === id)?.Name ?? id);
        check('S10: ...and the new playlist gets that song, not the station', has.length === 1 && has[0] === B.title, list ? has.join(' | ') || 'empty' : 'no such playlist on the server'); }
    } }
  return finish();
  function finish() { voice.close(); stopAll(); const failed = checks.filter((c) => !c).length; console.log(`sweep-radio: ${checks.length - failed} passed, ${failed} failed`); process.exit(failed ? 1 : 0); }
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
