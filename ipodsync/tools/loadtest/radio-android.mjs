// Live radio on the phone, end to end on the emulator (owner, 16 Dec: queue 1s7, 1t0, 1t9, 1u0, 1u8): a pretend station plays one of the library's songs, then
// marked adverts, then another song. The phone must show each when it is HEARD, say "Ad break", cover it with a song of the library after the DJ's line, and come
// back to the station. Started by run-android.ps1 -Driver radio-android.mjs, as dj-android.mjs; the FLACie Web it runs is .pub-dj (dotnet publish src/FLACie.Server).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, onScreen, mediaSession, shot, openSignIn } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', ''));
const SHOTS = arg('shots', here);   // the pictures of every size (GitHub keeps what lies there)
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[radio]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 30 songs of 45 s, its shared profile naming the local FLACie Web
  // 1s7: one tune for every song (notes changing every quarter second, the same each run), so the station can play song A from partway through and
  // FLACie Web can find where by its sound
  const TUNE = (() => { const n = 8000 * 90, b = Buffer.alloc(n * 2); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    let f = 440; for (let i = 0; i < n; i++) { if (i % 2000 === 0) f = 220 + Math.floor(rnd() * 24) * 40; b.writeInt16LE(Math.round(5000 * Math.sin(i * 2 * Math.PI * f / 8000)), i * 2); } return b; })();
  const tuneWav = path.join(here, 'radio-tune.wav');
  { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + TUNE.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(TUNE.length, 40); fs.writeFileSync(tuneWav, Buffer.concat([h, TUNE])); }
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '90', '--audio', tuneWav, '--audiofor', 'Song 4'], { stdio: 'ignore', windowsHide: true }));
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
  // (a name that fits the line over the cover: a longer one glides there without end, and uiautomator can only read a screen that rests, so half the looks came back empty, 30 Dec)
  const list = [{ stationuuid: 'lab-ads', name: 'LAB DANCE UK: 24/7', url_resolved: `http://127.0.0.1:${STN}/live`, favicon: '', tags: 'dance', country: 'The United States Of America',
    countrycode: 'US', language: 'english', codec: 'MP3', bitrate: 128, votes: 900, lastcheckok: 1 }];
  list.push({ ...list[0], stationuuid: 'lab-night', name: 'LAB NIGHT', url_resolved: `http://127.0.0.1:${STN}/live-night`, votes: 5 });   // (1d0: where Next station goes)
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
  // (song A is on for 60 s, with 25 it was over before a slow emulator had its lyrics open and the sound had been placed, 25 Dec)
  const M1 = mp3Of(410, (sec) => sec <= 60), M2 = mp3Of(410, () => false);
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
    const said = () => at() <= 60 ? \`StreamTitle='\${A.artist} - \${A.title}';\` : at() <= 135 ? "StreamTitle='';adw_ad='true';" : \`StreamTitle='\${B.artist} - \${B.title}';\`;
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
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${STN}`, FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh('logcat -G 8M', { quiet: true });   // (half an hour of a radio is more than Android keeps by itself: what the cover said was gone, 30 Dec)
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
  const step = (n) => { try { shot(path.join(here, `radio-shot-${n}.png`)); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  // 1s7: FLACie Web fingerprints the library a couple of minutes after it starts; the station's sound can only be placed in a song after that
  { const t0 = Date.now(); while (Date.now() - t0 < 300_000 && !/Fingerprinting: \d+ of \d+ songs ready/.test(webLog.join(''))) await sleep(3000);
    log('fingerprints:', (/Fingerprinting: \d+ of \d+ songs ready/.exec(webLog.join('')) ?? ['not ready after 5 min'])[0]); }
  await sleep(15000);   // the library, the account sync (FLACie Web's address) and the DJ settings
  // Search finds the station; a tap plays it
  const nav = (dump() ?? []).find((x) => label(x).toLowerCase() === 'search' && x.cy >= 1900); if (nav) tapNode(nav); await sleep(2000);
  const sb = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
  const box = (sb ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (sb ?? []).find((x) => /EditText/.test(x.cls)); if (box) tapAt(box.cx, box.cy); await sleep(800);
  typeText('lab dance'); await sleep(1000); key('KEYCODE_BACK');
  const st = await waitUi((n) => n.some((x) => /LAB DANCE UK/.test(label(x)) && !/EditText/.test(x.cls)), 30000, 1500);
  step('search');
  tapNode(st.filter((x) => /LAB DANCE UK/.test(label(x)) && !/EditText/.test(x.cls))[0]);
  // what the phone says is on, every half second, with how long since the station was tuned in
  const seen = []; const t0 = Date.now(); let shots = new Set();
  const opened = () => { const mini = (dump() ?? []).filter((n) => label(n) === A.title && n.cy > 1800).pop(); if (mini) { tapNode(mini); return true; } return false; };
  let coverRgb = null; // (a song's cover is red, the station's tile teal: red leads clearly, however dark the player draws it)
  const red = (c) => !!c && c[0] > 60 && c[0] > c[1] * 1.8 && c[0] > c[2] * 1.4;
  const readCover = async () => { try { const { execFileSync } = await import('node:child_process');
    return JSON.parse(String(execFileSync('python', ['-I', '-c', `import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); w, h = im.size
px = [im.getpixel((x, y)) for x in range(int(w*.35), int(w*.65), 8) for y in range(int(h*.28), int(h*.42), 8)]
print(json.dumps([round(sum(p[i] for p in px)/len(px)) for i in range(3)]))`, path.join(here, 'radio-shot-np-song.png')])).trim()); } catch (e) { log('cover read failed', String(e).slice(0, 120)); return null; } };
  let np = false;
  let adUi = null;
  let lyricsSeen = null;
  let backUi = null;
  // (75 s of adverts: with 35 a slow emulator was still reading the screen when the next song came on, 24 Dec)
  // (also noted while the words are looked at: on a slow emulator that took over a minute and the whole "Ad break" went by unseen, 31 Dec)
  const note = () => { const d = mediaSession().description ?? '', at = tunes[0] ? (Date.now() - tunes[0]) / 1000 : 0; if (d && seen[seen.length - 1]?.d !== d) { seen.push({ at, d }); log(at.toFixed(1), d); } return d; };
  let looked = '';
  while (Date.now() - t0 < 240000) {
    const d = note();
    if (d && looked !== d) { looked = d;
      if (np) { await sleep(700); const k = 'np-' + seen.length; if (!shots.has(k)) { shots.add(k); step(k); }
        // 1y2 (owner, 17 Dec: "…"): during the adverts Now Playing says Ad break; since 22 Dec (3s5) in the chip under the artist, as every short message
        // (the phone may already be playing one of your songs over the break, so the screen is read, not only the name the player gives)
        if (!adUi) for (let i = 0; i < (/^Ad break/.test(d) ? 6 : 1) && !adUi; i++) { const ui = (dump() ?? []).map((n) => ({ t: label(n), cy: n.cy, cx: n.cx, b: n.bounds })).filter((n) => n.t); if (ui.some((n) => /^Ad break( ·|$)/.test(n.t)) && ui.some((n) => /^\d+:\d\d \/ \d+:\d\d$/.test(n.t))) { adUi = ui;
          // 2a3 (owner, 17 Dec): going back to the station while its adverts are still on says Ad break and gives the song back
          const back = (dump() ?? []).find((n) => label(n) === 'Back'); if (back) { tapNode(back); await sleep(3000);
            const st = (dump() ?? []).map((n) => label(n)).filter(Boolean); backUi = { station: st, desc: mediaSession().description ?? '' };
            const again = (dump() ?? []).find((n) => /^(Play a song|Back to the song|Play the song)/.test(label(n)) || /^Song \d+$/.test(label(n))); if (again) { tapNode(again); for (let i = 0; i < 24 && /^Ad break|LAB DANCE/.test(mediaSession().description ?? ''); i++) await sleep(500); backUi.after = mediaSession().description ?? ''; backUi.ui = (dump() ?? []).map((n) => label(n)).filter(Boolean).slice(0, 14); } } } else if (i < 5) await sleep(500); } } }
    if (!np && d.startsWith(A.title + ',')) { np = opened(); if (np) { await sleep(1500); step('np-song');
      // (the page opens with a movement and the cover comes in with it: read again until it stands, 25 Dec)
      coverRgb = await readCover(); for (let i = 0; i < 5 && !red(coverRgb); i++) { await sleep(1200); step('np-song'); coverRgb = await readCover(); }
      // 1s7: the station is 10 s into song A plus however long it has been on: its lyrics open on that line, not the first
      const ly = (dump() ?? []).find((n) => label(n) === 'Lyrics'); if (ly) { tapNode(ly); for (let i = 0; i < 25 && !/Radio: lyrics lined up by sound/.test(webLog.join('')); i++) { note(); await sleep(1000); }
        // (the phone asks every 3 s while it waits for the place: looked at until the first line is gone, 15 s at most; one look right after 3 s was a race, 30 Dec)
        for (let i = 0; i < 6; i++) { note(); await sleep(2500); note(); lyricsSeen = { at: (Date.now() - tunes[0]) / 1000, ui: (dump() ?? []).map((n) => ({ t: label(n), cy: n.cy, sel: n.selected, desc: n.desc })).filter((n) => n.t) }; if (lyricsSeen.ui.length && !lyricsSeen.ui.some((n) => n.t === 'Under the city lights we run')) break; }
        step('np-lyrics');
        // the words are closed again for the steps after this, seen to be closed: they stayed open and hid the time line and the chip (30 Dec)
        for (let i = 0; i < 4; i++) { note(); const u = dump() ?? [], b = u.find((n) => label(n) === 'Back to the cover'); if (u.length && !b) break; if (b) tapNode(b); await sleep(1500); } } } }
    if (d.startsWith(B.title + ',') && /LAB DANCE/.test(d)) break;
    await sleep(500);
  }
  await sleep(4000); step('np-back');
  // 1x4 (owner, 17 Dec: "…"): the heart opens the app's own sheet of two choices, the
  // player still there behind it; 1x1 ("…"): Info on radio has the song's own rows and the station's card
  const lab = () => (dump() ?? []).map(label).filter(Boolean);
  const heart = (dump() ?? []).find((n) => label(n) === 'Like'); let sheet = [], behind = false, info = [];
  // (a red line says what stood there instead: a run's pictures need a sign-in)
  const noHeart = heart ? '' : `no Like button; ${onScreen()}`;
  if (heart) { tapNode(heart); await sleep(1800); sheet = lab(); behind = sheet.some((t) => /^DAB radio( ·|,) /i.test(t)); step('like-sheet'); key('KEYCODE_BACK'); await sleep(1200); }
  const infoTab = (dump() ?? []).find((n) => label(n) === 'Song info' || label(n) === 'Info');
  if (infoTab) { tapNode(infoTab); await sleep(3500); info = lab(); step('info'); for (let i = 0; i < 9 && !info.some((t) => /^station$/i.test(t)); i++) { sh('input swipe 540 1200 540 450 400'); await sleep(900); info = info.concat(lab()); } step('info-down'); }
  // 1d0: the notification's own buttons on a live station: Save station keeps it, Next station goes to the next of your stations. 1g9: your stations and what you play often
  // show where the web shows them: among Home's radio stations (that they lead from the next start on is radio-places-android.mjs's), and under Frequently played on the Radio page
  const extra = {};
  const saved = async () => (await (await fetch(`${WEBURL}/api/radio/saved`, { headers: TOKEN })).json()).map((x) => x.id);
  const inShade = async (re) => { sh('cmd statusbar expand-notifications'); await sleep(2000); const n = await waitUi((x) => x.some((y) => re.test(label(y))), 10000, 700); const b = n?.find((y) => re.test(label(y))); try { shot(path.join(here, `radio-shot-shade-${/Next/.test(re.source) ? 'next' : 'save'}.png`)); } catch { }
    if (b) tapNode(b); await sleep(2500); sh('cmd statusbar collapse'); await sleep(1200); return !!b; };
  try {
    extra.saveSeen = await inShade(/^Save station$/); for (let i = 0; i < 10 && !(extra.saved ?? []).includes('lab-ads'); i++) { extra.saved = await saved(); await sleep(700); }
    await fetch(`${WEBURL}/api/radio/live?q=lab`, { headers: TOKEN }); await fetch(`${WEBURL}/api/radio/saved/lab-night?on=true`, { method: 'POST', headers: TOKEN });
    for (let i = 0; i < 4 && (dump() ?? []).some((n) => /^Close Now Playing/.test(label(n))); i++) { key('KEYCODE_BACK'); await sleep(1300); }
    const tabTo = async (name) => { const t = (dump() ?? []).find((x) => label(x) === name && x.cy >= 1900); if (t) { tapNode(t); await sleep(2500); } };
    await tabTo('Library'); await tabTo('Home');
    let row = null, head = null, near = [];
    // (4v0: the stations stand under the Radio choice over Home's half circle since 29 Dec, no longer in a row further down)
    // (a first start has two cards above everything, the welcome and the setting up: the Radio choice stood below the screen, 1 Jan)
    { const g = find(await waitUi((n) => n.some((x) => /^(Got it|Radio)$/.test(label(x))), 20000, 1000) ?? [], 'Got it'); if (g) { tapNode(g); await sleep(1200); } }
    const choice = (n) => n.find((x) => label(x) === 'Radio' && x.cy > 300 && x.cy < 1500);
    let chip = null; for (let i = 0; i < 8 && !chip; i++) { const n = dump() ?? []; if (choice(n)) chip = n; else { sh('input swipe 540 1500 540 1000 500'); await sleep(1000); } } try { fs.mkdirSync(SHOTS, { recursive: true }); shot(path.join(SHOTS, 'radio-home-first.png')); } catch { }
    if (chip) { tapNode(choice(chip)); await sleep(3000); try { shot(path.join(SHOTS, 'radio-home-pressed.png')); } catch { } }
    for (let i = 0; i < 8 && !row?.length; i++) { near = dump() ?? []; head = near.find((x) => label(x) === 'Radio stations'); if (head) row = near.filter((x) => /^Play /.test(x.desc || '') && x.cy > head.cy).sort((p, q) => p.cy - q.cy); if (!row?.length) { sh('input swipe 540 1500 540 1000 500'); await sleep(900); } }
    step('home-radio'); if (!row) { extra.homeSaid = `no Radio stations (${chip ? 'the Radio choice was pressed' : 'no Radio choice'}); ${onScreen()}`; try { shot(path.join(SHOTS, 'radio-home.png')); } catch { } }
    // a card whose own node carries no words is named by what stands in it (25 Dec: three cards without a name, and no way to tell what they were)
    const named1 = (x) => label(x) || near.filter((y) => label(y) && y.x1 >= x.x1 && y.x2 <= x.x2 && y.y1 >= x.y1 && y.y2 <= x.y2).map(label).join(' + ') || `no name at ${x.x1},${x.y1} ${x.w}x${x.h}`;
    extra.home = (row ?? []).map(named1);
    const card = (row ?? []).find((x) => /LAB DANCE/.test(named1(x))); if (card) tapNode(card); await sleep(6000);
    extra.nextSeen = await inShade(/^Next station$/); for (let i = 0; i < 24 && !/LAB NIGHT/.test(extra.next ?? ''); i++) { extra.next = mediaSession().description ?? ''; await sleep(500); }
    let all = null; for (let i = 0; i < 6 && !all; i++) { all = (dump() ?? []).find((x) => label(x) === 'The Radio page'); if (!all) { sh('input swipe 540 900 540 1500 500'); await sleep(900); } } if (all) { tapNode(all); await sleep(4000); }
    for (let i = 0; i < 8 && !extra.often; i++) { const n = dump() ?? [], h = n.find((x) => label(x) === 'Frequently played'); const under = h && n.find((x) => /LAB DANCE/.test(label(x)) && x.cy > h.cy && x.cy < h.cy + 700); if (under) { extra.often = label(under); break; } sh('input swipe 540 1500 540 1050 500'); await sleep(900); }
    step('radio-often');
  } catch (e) { extra.broke = String(e).slice(0, 200); }
  const clockAhead = Number(String(sh('date +%s', { quiet: true })).trim()) * 1000 + 500 - Date.now();
  const adEpoch = Number((String(sh('logcat -d -v epoch -s FLACieDiag', { quiet: true }) ?? '').split('\n').find((l) => /radio: ad break on/.test(l)) ?? '').trim().split(/\s+/)[0]) || 0;
  const lc = String(sh('logcat -d', { quiet: true }) ?? ''); fs.writeFileSync(path.join(here, 'radio-logcat.txt'), lc);
  const diag = lc.split('\n').filter((l) => /FLACieDiag/.test(l)); console.log(diag.slice(-25).join('\n'));
  // 1g2: the song on air is one of the library's and wears its cover: Now Playing and the bar fit every size, with pictures of both (said with the other checks below).
  // Last of all: run before the heart, everything after it went red (runs 51828045083, 51862280042). Next station, round your two, tunes the song's station in again
  const fits = []; const fitCheck = (...a) => fits.push(a); fs.mkdirSync(SHOTS, { recursive: true });
  // (a list scrolled up has only its own way back in sight, not the player's: taken for closed, 31 Dec)
  const isOpen = () => (dump() ?? []).some((n) => /^(Close Now Playing|Back to the cover)/.test(label(n)));
  const openNp = async () => { for (let i = 0; i < 4 && !isOpen(); i++) { const u = dump() ?? [], b = u.find((n) => /Open Now Playing/.test(label(n)));
    // (on the bar's cover: its middle can be the DJ button, whose sheet then lay over every size, 26 Dec)
    if (u.some((n) => label(n) === 'Drag to close')) key('KEYCODE_BACK'); else if (b) tapNode({ cx: b.x1 + Math.round((b.y2 - b.y1) / 2), cy: b.cy }); await sleep(2000); } };
  const onB = () => { const d = mediaSession().description ?? ''; return d.startsWith(B.title + ',') && /LAB DANCE/.test(d); };
  try {
    if (!/LAB DANCE/.test(mediaSession().description ?? '')) await inShade(/^Next station$/);
    for (let i = 0; i < 60 && !onB(); i++) await sleep(1000);
    fitCheck('1g2: the song on air is back for the size pictures', onB(), mediaSession().description ?? '');
    // still while it is only looked at
    sh('settings put global animator_duration_scale 0'); key('KEYCODE_HOME'); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500);
    sh('cmd statusbar collapse'); await sleep(1500);   // (Next station was pressed in the shade: it still stood open over the bar, 26 Dec)
    await openNp();
    await fitsEverywhere({ name: 'on-air-now-playing', there: new RegExp(`^(${A.title}|${B.title})$`), before: openNp, check: fitCheck, shots: SHOTS });
    // 4l9: Up next on a station: the dial with what each station plays, the songs that were on, and a press that says the station stops before it does
    try {
      await openNp(); const upTab = async () => { for (let i = 0; i < 4; i++) { const u = dump() ?? []; if (u.some((n) => /^(Was on|Info about the station|INFO)$/.test(label(n)) || /The station stops$/.test(label(n)))) return;
        // (a button of its own on a wide player, else under the three dots)
        const t = u.find((n) => label(n) === 'Up next') ?? u.find((n) => /^Player options/.test(label(n))) ?? u.find((n) => /^More options$/.test(label(n))); if (t) tapNode(t); await sleep(2500); } };
      const wasRow = (u) => u.find((n) => /^Play .*The station stops$/.test(label(n))), down = async () => { for (let i = 0; i < 4 && !wasRow(dump() ?? []); i++) { sh('input swipe 540 1600 540 1100 500'); await sleep(1200); } };
      await upTab(); await down(); step('up-next-radio'); try { shot(path.join(SHOTS, 'radio-up-next.png')); } catch { }
      let u = dump() ?? []; const row = wasRow(u); fitCheck('4l9: Up next on a station lists the songs that were on', !!row, row ? label(row) : u.map(label).filter(Boolean).slice(0, 25).join(' | '));
      if (row) {
        tapNode(row); u = await waitUi((n) => has(n, 'Keep the radio'), 8000, 700) ?? []; try { shot(path.join(SHOTS, 'radio-song-ask.png')); } catch { }
        fitCheck('4l9: a press says first that the station stops', has(u, 'Keep the radio') && u.some((n) => /stops\. After this song your queue goes on as always/.test(label(n))), u.map(label).filter(Boolean).slice(0, 12).join(' | '));
        const keep = find(u, 'Keep the radio'); if (keep) tapNode(keep); await sleep(2500);
        fitCheck('4l9: Keep the radio keeps it', /LAB DANCE/.test(mediaSession().description ?? ''), mediaSession().description ?? '');
        await fitsEverywhere({ name: 'radio-up-next', there: /The station stops$/, before: async () => { await openNp(); await upTab(); }, check: fitCheck, shots: SHOTS });
        await openNp(); await upTab(); await down(); const again = wasRow(dump() ?? []), name = again ? /^Play (.*?): /.exec(label(again))?.[1] ?? '' : ''; if (again) tapNode(again);
        const play = find(await waitUi((n) => has(n, 'Play the song'), 8000, 700) ?? [], 'Play the song'); if (play) tapNode(play);
        let now = ''; for (let i = 0; i < 24 && !(name && now.startsWith(name + ',') && !/LAB /.test(now)); i++) { await sleep(500); now = mediaSession().description ?? ''; }
        fitCheck('4l9: Play the song plays it and the station is off', !!name && now.startsWith(name + ',') && !/LAB /.test(now), `${name}: ${now}`);
        // back to the station for what follows
        for (let i = 0; i < 4 && isOpen(); i++) { key('KEYCODE_BACK'); await sleep(1300); }
        const h = (dump() ?? []).find((x) => label(x) === 'Home' && x.cy >= 1900); if (h) { tapNode(h); await sleep(2500); }
        const chip = (dump() ?? []).find((x) => label(x) === 'Radio' && x.cy < 1500); if (chip) { tapNode(chip); await sleep(3000); }   // (4v0: the stations stand under this choice)
        let c = null; for (let i = 0; i < 6 && !c; i++) { c = (dump() ?? []).find((x) => /^Play .*LAB DANCE/.test(x.desc || '')); if (!c) { sh('input swipe 540 1500 540 1100 500'); await sleep(900); } } if (c) tapNode(c);
        for (let i = 0; i < 40 && !onB(); i++) await sleep(1000);
        fitCheck('4l9: the station plays again when it is pressed', /LAB DANCE/.test(mediaSession().description ?? ''), mediaSession().description ?? '');
      }
    } catch (e) { fitCheck('4l9: Up next on a station was looked at', false, String(e).slice(0, 200)); }
    // 4t7: the page wears the cover's own colours, not the fallback ones (seen green beside a red cover, 28 Dec)
    { const l = String(sh('logcat -d', { quiet: true }) ?? '').split('\n').filter((x) => /FLACieColour|FLACieCover/.test(x)); const last = l.filter((x) => /now-playing (cover|last|default|none)/.test(x)).pop() ?? '';
      console.log(l.slice(-20).join('\n')); fitCheck("4t7: on radio the page has the cover's colours", /now-playing cover/.test(last), last.slice(-90)); }
    for (let i = 0; i < 4 && isOpen(); i++) { key('KEYCODE_BACK'); await sleep(1300); }
    await fitsEverywhere({ name: 'on-air-bar', there: new RegExp(`^(${A.title}|${B.title})\\b.*Open Now Playing`), check: fitCheck, shots: SHOTS });
  } catch (e) { fitCheck('1g2: Now Playing and the bar were looked at on every size', false, String(e).slice(0, 200)); }
  voice.close(); stopAll();
  const checks = []; const check = (name, pass, detail = '') => { checks.push(!!pass); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  const when = (f) => seen.find(f)?.at ?? -1;
  console.log('lyricsSeen: ' + JSON.stringify(lyricsSeen));
  { const words = ['Under the city lights we run', 'Every heartbeat calling out your name', 'Hold on hold on we are almost home', 'Turn it up and let the night begin', 'Nothing ever felt as good as this',
      'Sing it loud and never let it go', 'We were young and we were burning bright', 'Every word you said is in my head', 'Dancing slow beneath the neon sky', 'This is where the story starts again'];
    const shown = (lyricsSeen?.ui ?? []).filter((n) => words.includes(n.t)).sort((a, b) => a.cy - b.cy).map((n) => words.indexOf(n.t));
    // the station plays song A from 10 s in, so ~20 s after tuning in it is ~30 s into the song: the last lines (a line every 2.5 s from 0.5 s), not the first
    check('1s7: joining a station mid-song, its lyrics open where the song is (found by its sound), not at the first line', shown.length > 0 && shown[0] >= 5,
      `lines shown ${JSON.stringify(shown)} at ${lyricsSeen?.at?.toFixed(1)} s; ${(webLog.join('').match(/Radio: lyrics lined up by sound[^\r\n]*/) ?? ['no sound match'])[0]}`); }
  const adName = when((x) => /^Ad break/.test(x.d)), song = when((x) => x.d.startsWith(A.title + ',') && x.d.includes('Lab') || x.d.startsWith(A.title + ',') && /LAB DANCE/.test(x.d));
  // (one of your songs may cover the adverts within seconds, and a slow emulator then never reads the name "Ad break" in between, 1 Jan: the phone's own line about it has the time as well)
  const adLine = tunes[0] && adEpoch ? (adEpoch * 1000 - clockAhead - tunes[0]) / 1000 : -1, ad = adName >= 0 ? adName : adLine;
  log('the ad break: read as a name at', adName.toFixed(1), 's, the phone\'s own line at', adLine.toFixed(1), 's');
  const after = ad >= 0 ? seen.filter((x) => x.at > ad) : [];
  for (const f of fits) check(...f);
  check('the song on air is shown', song >= 0, String(song));
  check('"Ad break" is said when it is heard, not when the station sends it', ad > 59, `sent at 53 s (a burst ahead), heard from 60 s, said at ${ad.toFixed(1)} s`);
  check('the DJ says so over the adverts', diag.some((l) => /ad break on/.test(l)) && diag.some((l) => /DJ's voice is playing/.test(l)));
  { const ab = (adUi ?? []).find((n) => /^Ad break( ·|$)/.test(n.t)), time = (adUi ?? []).find((n) => /^\d+:\d\d \/ \d+:\d\d$/.test(n.t));
    check('1y2: during the adverts the chip under the artist says Ad break (3s5)', !!ab && !!time && ab.cy > time.cy, ab && time ? `Ad break at ${ab.cy}, time line at ${time.cy}` : 'not seen'); }
  log('2a3:', JSON.stringify(backUi)?.slice(0, 900));
  check('2a3: going back during the adverts says Ad break and gives the song back', !!backUi && /LAB DANCE/.test(backUi.desc) && backUi.station.some((x) => /^Ad break/.test(x)) && /^Song \d+/.test(backUi.after ?? ''),
    backUi ? `station: ${backUi.desc.slice(0, 60)}; song again: ${(backUi.after ?? 'no button').slice(0, 40)}` : 'not reached');
  // (the names are not sampled while the way back and forth is tried, 2a3: the song it came back to is the one covering the adverts)
  { const cover = [after[0]?.d, backUi?.after].find((d) => d && !/LAB DANCE|Ad break/.test(d));
    check('one of your songs covers it', !!cover, cover ?? after[0]?.d ?? 'nothing'); }
  check('the station comes back', after.some((x) => x.d.startsWith(B.title + ',') && /LAB DANCE/.test(x.d)), after.map((x) => x.d).join(' | '));
  // 1h3 (owner, 14 Dec: "…"): the song on air wears its own cover (the mock's songs have red covers; a station with no song shows its
  // dark teal tile with the radio mark), read from the middle of the cover in the Now Playing shot
  check('the song on air shows its own cover', red(coverRgb), JSON.stringify(coverRgb));
  { const ad = spoken.find((b) => /advert|ad break|break/i.test(b)) ?? spoken.join(' / ');
    log('voice asked:', spoken.map((b) => b.slice(0, 160)).join(' || '));
    // 1t0 (owner, 16 Dec: "…"): the station by its short name only
    check('the DJ says the station\'s short name, not its whole title', /LAB DANCE/i.test(ad) && !/biggest anthems|24\/7|London/i.test(ad), ad.slice(0, 200)); }
  check('the heart opens a sheet: the song or the station', sheet.some((t) => /song to liked songs/.test(t)) && sheet.some((t) => /to your stations$/.test(t)), noHeart || sheet.slice(0, 12).join(' | '));
  check('the player stays behind the sheet (no black page)', behind);
  check('Info on radio has the song\'s own rows and the station', info.some((t) => /^album$/i.test(t)) && info.some((t) => /^artist$/i.test(t)) && info.some((t) => /^station$/i.test(t)), info.slice(0, 30).join(' | '));
  check('1d0: Save station in the notification keeps the station', !!extra.saveSeen && (extra.saved ?? []).includes('lab-ads'), JSON.stringify(extra.saved ?? extra));
  check('1d0: Next station in the notification goes to the next of your stations', !!extra.nextSeen && /LAB NIGHT/.test(extra.next ?? ''), JSON.stringify({ next: extra.next, home: extra.home, saved: extra.saved, broke: extra.broke }));
  check('1d0: nothing from the library is queued behind a station (Next station goes round your stations)', !lc.split('\n').some((l) => /Autoplay added \d+ after "LAB /.test(l)), (/Autoplay added[^\n]*after "LAB [^\n]*/.exec(lc) ?? [''])[0].slice(0, 160));
  check('1g9: Search finds a station by its name', !!st, 'typed "lab dance"');
  check('1g9: your stations stand among Home\'s radio stations', (extra.home ?? []).some((x) => /LAB (DANCE|NIGHT)/.test(x)), extra.homeSaid ?? (extra.home ?? []).join(' | '));
  check('1g9: a station you play stands under Frequently played', !!extra.often, extra.often ?? extra.broke ?? 'not found');
  // who asked FLACie Web for the station's sound, and why each listen ended (the reconnects, 2c9)
  for (const l of webLog.join('').split(/\r?\n/)) if (/Radio: |Recognise: |Fingerprinting|\/api\/radio\/[^ ]*(stream|live|play)/i.test(l)) log('web:', l.trim().slice(0, 260));
  const failed = checks.filter((c) => !c).length; console.log(`radio: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
