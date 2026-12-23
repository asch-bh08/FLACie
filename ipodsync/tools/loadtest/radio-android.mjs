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
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
// --quiet: only 2a9, a station that never names what it plays: FLACie Web knows the song by its sound and the phone shows it. A walk of its own, so nothing the
// other station does (its adverts, a song over them) is in the way
const QUIET = process.argv.includes('--quiet');
// --upnext: only 1y0, Up next while your song covers the adverts and with the station on air
const UPNEXT = process.argv.includes('--upnext');
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', ''));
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
  const voice = http.createServer((req, res) => { let body = ''; req.on('data', (d) => body += d); req.on('end', () => setTimeout(() => { spoken.push(body.slice(0, 400)); said++; res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': clip.length }); res.end(clip); }, VOICE_MS)); }).listen(VOICE, '127.0.0.1');

  // the station directory and one station: "icy" names in the sound, as Bauer's send them. 8 s of sound at once (real stations send a burst), then live
  const STN = Number(arg('station', 5397 + Number(process.env.FLACIE_PORT_SHIFT || 0))), tunes = [];
  const list = [{ stationuuid: 'lab-ads', name: 'LAB DANCE UK: The biggest anthems 24/7 - London', url_resolved: `http://127.0.0.1:${STN}/live`, favicon: '', tags: 'dance', country: 'The United States Of America',
    countrycode: 'US', language: 'english', codec: 'MP3', bitrate: 128, votes: 900, lastcheckok: 1 },
    { stationuuid: 'lab-quiet', name: 'ZQXV QUIET UK', url_resolved: `http://127.0.0.1:${STN}/quiet`, favicon: '', tags: 'dance', country: 'The United States Of America',
    countrycode: 'US', language: 'english', codec: 'MP3', bitrate: 128, votes: 800, lastcheckok: 1 }].filter((x) => QUIET === (x.stationuuid === 'lab-quiet'));
  if (UPNEXT) list.push({ ...list[0], stationuuid: 'lab-jazz', name: 'LAB JAZZ UK', url_resolved: `http://127.0.0.1:${STN}/live`, votes: 700 });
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
  const M1 = mp3Of(410, (sec) => sec <= (QUIET ? 35 : 25)), M2 = mp3Of(410, () => false);
  log('station sound:', M1.length, 'bytes of MP3 for', 410, 's');
  const station = new Worker(`const http = require('node:http'); const { parentPort, workerData } = require('node:worker_threads');
    const { STN, RATE, A, B, list } = workerData; let firstAt = 0; const M1 = Buffer.from(workerData.M1), M2 = Buffer.from(workerData.M2); let turns = 0;
    http.createServer((req, res) => {
    const quiet = req.url.startsWith('/quiet');
    if (!req.url.startsWith('/live') && !quiet) { parentPort.postMessage({ asked: req.url }); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(list)); }
    const turn = quiet ? 1 : ++turns; parentPort.postMessage({ at: Date.now(), turn, by: req.headers['user-agent'] ?? '?', range: req.headers['range'] ?? '' });
    res.writeHead(200, { 'content-type': 'audio/mpeg', 'icy-metaint': String(RATE), 'icy-br': '128' });
    const h = Buffer.alloc(0), unusedWav = Buffer.alloc(44); unusedWav.write('RIFF', 0); unusedWav.writeUInt32LE(0x7ffffff0, 4); unusedWav.write('WAVEfmt ', 8); unusedWav.writeUInt32LE(16, 16); unusedWav.writeUInt16LE(1, 20); unusedWav.writeUInt16LE(1, 22); unusedWav.writeUInt32LE(8000, 24); unusedWav.writeUInt32LE(RATE, 28);
    unusedWav.writeUInt16LE(2, 32); unusedWav.writeUInt16LE(16, 34); unusedWav.write('data', 36); unusedWav.writeUInt32LE(0x7fffffd0, 40);
    let sec = 0, pending = h;
    if (turn === 1) firstAt = Date.now();
    // where the station is by the clock (a listener who comes back mid-break joins the break, as on a real station): the first one's seconds
    const at = () => turn === 1 ? sec : 8 + Math.floor((Date.now() - firstAt) / 1000);
    const said = () => quiet ? "StreamTitle='';" : at() <= 25 ? \`StreamTitle='\${A.artist} - \${A.title}';\` : at() <= 60 ? "StreamTitle='';adw_ad='true';" : \`StreamTitle='\${B.artist} - \${B.title}';\`;
    const one = () => { sec++; const src = turn === 1 ? M1 : M2, tone = Buffer.alloc(RATE); src.copy(tone, 0, Math.min((sec - 1) * RATE, src.length), Math.min(sec * RATE, src.length));
      pending = Buffer.concat([pending, tone]);
      while (pending.length >= RATE) { res.write(pending.subarray(0, RATE)); const t = Buffer.from(said()), n = Math.ceil(t.length / 16), m = Buffer.alloc(1 + n * 16); m[0] = n; t.copy(m, 1); res.write(m); pending = pending.subarray(RATE); } };
    for (let i = 0; i < 8; i++) one();
    const from = Date.now();   // by the clock: this process stands still while it reads the phone's screen
    const t = setInterval(() => { if (res.destroyed || sec > 400) { clearInterval(t); return res.end(); } while (sec < 8 + (Date.now() - from) / 1000) one(); }, 250); req.on('close', () => clearInterval(t));
    }).listen(STN, '127.0.0.1', () => parentPort.postMessage({ ready: true }));`, { eval: true, workerData: { STN, RATE, A, B, list, M1, M2 } });
  await new Promise((ok, no) => { station.on('message', (m) => { if (m.ready) return ok(); if (m.asked) return log('station list asked:', m.asked); tunes.push(m.at); log('tuned in, time', m.turn, 'by', m.by, m.range); }); station.on('error', no); });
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
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  tapNode(find(ui, 'Sign in with Jellyfin'));
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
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
  if (QUIET) return quietStation(A, webLog);
  typeText('lab dance'); await sleep(1000); key('KEYCODE_BACK');
  const st = await waitUi((n) => n.some((x) => /LAB DANCE UK/.test(label(x)) && !/EditText/.test(x.cls)), 30000, 1500);
  step('search');
  tapNode(st.filter((x) => /LAB DANCE UK/.test(label(x)) && !/EditText/.test(x.cls))[0]);
  if (UPNEXT) return upNext(A, B);
  // what the phone says is on, every half second, with how long since the station was tuned in
  const seen = []; const t0 = Date.now(); let shots = new Set();
  const opened = () => { const mini = (dump() ?? []).filter((n) => label(n) === A.title && n.cy > 1800).pop(); if (mini) { tapNode(mini); return true; } return false; };
  let np = false;
  let adUi = null;
  let lyricsSeen = null;
  let backUi = null;
  while (Date.now() - t0 < 150000) {
    const d = mediaSession().description ?? ''; const at = tunes[0] ? (Date.now() - tunes[0]) / 1000 : 0;
    if (d && seen[seen.length - 1]?.d !== d) { seen.push({ at, d }); log(at.toFixed(1), d);
      if (np) { await sleep(700); const k = 'np-' + seen.length; if (!shots.has(k)) { shots.add(k); step(k); }
        // 1y2 (owner, 17 Dec: "…"): during the adverts Now Playing says Ad break; since 22 Dec (3s5) in the chip under the artist, as every short message
        // (the phone may already be playing one of your songs over the break, so the screen is read, not only the name the player gives)
        if (!adUi) for (let i = 0; i < (/^Ad break/.test(d) ? 6 : 1) && !adUi; i++) { const ui = (dump() ?? []).map((n) => ({ t: label(n), cy: n.cy, cx: n.cx, b: n.bounds })).filter((n) => n.t); if (ui.some((n) => /^Ad break( ·|$)/.test(n.t)) && ui.some((n) => /^\d+:\d\d \/ \d+:\d\d$/.test(n.t))) { adUi = ui;
          // 2a3 (owner, 17 Dec): going back to the station while its adverts are still on says Ad break and gives the song back
          const back = (dump() ?? []).find((n) => label(n) === 'Back'); if (back) { tapNode(back); await sleep(3000);
            const st = (dump() ?? []).map((n) => label(n)).filter(Boolean); backUi = { station: st, desc: mediaSession().description ?? '' };
            const again = (dump() ?? []).find((n) => /^(Play a song|Back to the song|Play the song)/.test(label(n)) || /^Song \d+$/.test(label(n))); if (again) { tapNode(again); for (let i = 0; i < 24 && /^Ad break|LAB DANCE/.test(mediaSession().description ?? ''); i++) await sleep(500); backUi.after = mediaSession().description ?? ''; backUi.ui = (dump() ?? []).map((n) => label(n)).filter(Boolean).slice(0, 14); } } } else if (i < 5) await sleep(500); } } }
    if (!np && d.startsWith(A.title + ',')) { np = opened(); if (np) { await sleep(1500); step('np-song');
      // 1s7: the station is 10 s into song A plus however long it has been on: its lyrics open on that line, not the first
      const ly = (dump() ?? []).find((n) => label(n) === 'Lyrics'); if (ly) { tapNode(ly); await sleep(7000); lyricsSeen = { at: (Date.now() - tunes[0]) / 1000, ui: (dump() ?? []).map((n) => ({ t: label(n), cy: n.cy, sel: n.selected, desc: n.desc })).filter((n) => n.t) }; step('np-lyrics');
        const again = (dump() ?? []).find((n) => label(n) === 'Lyrics'); if (again) tapNode(again); await sleep(800); } } }
    if (d.startsWith(B.title + ',') && /LAB DANCE/.test(d)) break;
    await sleep(500);
  }
  await sleep(4000); step('np-back');
  // 1x4 (owner, 17 Dec: "…"): the heart opens the app's own sheet of two choices, the
  // player still there behind it; 1x1 ("…"): Info on radio has the song's own rows and the station's card
  const lab = () => (dump() ?? []).map(label).filter(Boolean);
  const heart = (dump() ?? []).find((n) => label(n) === 'Like'); let sheet = [], behind = false, info = [];
  if (heart) { tapNode(heart); await sleep(1800); sheet = lab(); behind = sheet.some((t) => /^DAB radio, /.test(t)); step('like-sheet'); key('KEYCODE_BACK'); await sleep(1200); }
  const infoTab = (dump() ?? []).find((n) => label(n) === 'Song info' || label(n) === 'Info');
  if (infoTab) { tapNode(infoTab); await sleep(3500); info = lab(); step('info'); for (let i = 0; i < 4; i++) { sh('input swipe 540 1200 540 450 400'); await sleep(900); info = info.concat(lab()); } step('info-down'); }
  const lc = String(sh('logcat -d', { quiet: true }) ?? ''); fs.writeFileSync(path.join(here, 'radio-logcat.txt'), lc);
  const diag = lc.split('\n').filter((l) => /FLACieDiag/.test(l)); console.log(diag.slice(-25).join('\n'));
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
  const ad = when((x) => /^Ad break/.test(x.d)), song = when((x) => x.d.startsWith(A.title + ',') && x.d.includes('Lab') || x.d.startsWith(A.title + ',') && /LAB DANCE/.test(x.d));
  const iAd = seen.findIndex((x) => /^Ad break/.test(x.d)); const after = iAd >= 0 ? seen.slice(iAd + 1) : [];
  check('the song on air is shown', song >= 0, String(song));
  check('"Ad break" is said when it is heard, not when the station sends it', ad > 24, `sent at 18 s (a burst ahead), heard from 25 s, said at ${ad.toFixed(1)} s`);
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
  let coverRgb = null;
  try { const { execFileSync } = await import('node:child_process');
    coverRgb = JSON.parse(String(execFileSync('python', ['-I', '-c', `import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); w, h = im.size
px = [im.getpixel((x, y)) for x in range(int(w*.35), int(w*.65), 8) for y in range(int(h*.28), int(h*.42), 8)]
print(json.dumps([round(sum(p[i] for p in px)/len(px)) for i in range(3)]))`, path.join(here, 'radio-shot-np-song.png')])).trim()); } catch (e) { log('cover read failed', String(e).slice(0, 120)); }
  check('the song on air shows its own cover', !!coverRgb && coverRgb[0] > 100 && coverRgb[0] > coverRgb[1] * 2, JSON.stringify(coverRgb));
  { const ad = spoken.find((b) => /advert|ad break|break/i.test(b)) ?? spoken.join(' / ');
    log('voice asked:', spoken.map((b) => b.slice(0, 160)).join(' || '));
    // 1t0 (owner, 16 Dec: "…"): the station by its short name only
    check('the DJ says the station\'s short name, not its whole title', /LAB DANCE/i.test(ad) && !/biggest anthems|24\/7|London/i.test(ad), ad.slice(0, 200)); }
  check('the heart opens a sheet: the song or the station', sheet.some((t) => /song to liked songs/.test(t)) && sheet.some((t) => /to your stations$/.test(t)), sheet.slice(0, 12).join(' | '));
  check('the player stays behind the sheet (no black page)', behind);
  check('Info on radio has the song\'s own rows and the station', info.some((t) => /^album$/i.test(t)) && info.some((t) => /^artist$/i.test(t)) && info.some((t) => /^station$/i.test(t)), info.slice(0, 30).join(' | '));
  // who asked FLACie Web for the station's sound, and why each listen ended (the reconnects, 2c9)
  for (const l of webLog.join('').split(/\r?\n/)) if (/Radio: |Recognise: |Fingerprinting|\/api\/radio\/[^ ]*(stream|live|play)/i.test(l)) log('web:', l.trim().slice(0, 260));
  const failed = checks.filter((c) => !c).length; console.log(`radio: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

/** 1y0: Up next over a station's adverts names the song as yours and the station it goes back to; with the station on air it lists stations, never as songs of 0:00. */
async function upNext(A, B) {
  const checks = []; const check = (name, pass, detail = '') => { checks.push(!!pass); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  const pic = (n) => { try { shot(path.join(arg('shots', here), `radio-shot-upnext-${n}.png`)); } catch { } }, d = () => mediaSession().description ?? '';
  const until = async (f, ms) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) if (f()) return true; return false; };
  const words = async (re) => { const ui = await waitUi((n) => n.some((x) => re.test(label(x))), 12000, 700); return (ui ?? dump() ?? []).map(label).filter(Boolean); };
  const tab = async () => { const t = (dump() ?? []).filter((n) => label(n) === 'Up next').pop(); if (t) { tapNode(t); await sleep(1500); } return !!t; };
  check('the first song is on air', await until(() => d().startsWith(A.title + ','), 40000), d());
  const mini = (dump() ?? []).filter((n) => label(n) === A.title && n.cy > 1800).pop(); if (mini) { tapNode(mini); await sleep(1500); }
  check('Now Playing has Up next', await tab());
  const air = await words(/^On air now$/); pic('on-air'); const air0 = air.filter((t) => /^0:00$/.test(t)).length;
  check('1y0: on air, Up next lists stations', air.includes('On air now') && air.some((t) => /^Radio stations · 1$/.test(t)) && air.some((t) => /LAB JAZZ UK/.test(t)), air.slice(0, 30).join(' | '));
  check('1y0: ...not as songs of 0:00', air0 === 0 && !air.some((t) => /^\d+ songs?\b/.test(t)));
  const own = await until(() => /^Song \d+,/.test(d()) && !/LAB DANCE/.test(d()), 60000); const song = d();
  check('one of your songs covers the adverts', own, song);
  const over = own ? await words(/^Then back to$/) : []; pic('adverts');
  check('1y0: over the adverts, Up next says it is your song meanwhile', over.includes('Your song during the adverts'), over.slice(0, 30).join(' | '));
  check('1y0: ...and which station it goes back to, and when', over.includes('Then back to') && over.some((t) => /LAB DANCE/.test(t)) && over.some((t) => /^Ad break/.test(t)));
  check('1y0: ...with no station of 0:00', over.filter((t) => /^0:00$/.test(t)).length === 0);
  check('1y0: the station comes back by itself', await until(() => d().startsWith(B.title + ',') && /LAB DANCE/.test(d()), 90000), d()); pic('back');
  stopAll(); const failed = checks.filter((c) => !c).length; console.log(`radio --upnext: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

/** 2a9: a song the station doesn't name. From Search with its box open: the station is found, played, and named by its sound within 75 s. */
async function quietStation(A, webLog) {
  const checks = []; const check = (name, pass, detail = '') => { checks.push(!!pass); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  const is = (x) => /ZQXV QUIET/.test(label(x)) && !/EditText/.test(x.cls);
  typeText('zqxv'); await sleep(1000); key('KEYCODE_BACK');
  const ui = await waitUi((n) => n.some(is), 30000, 1500);
  try { shot(path.join(arg('shots', here), 'radio-shot-quiet-search.png')); } catch { }
  check('2a9: the station is found', !!ui?.some(is), (dump() ?? []).map(label).filter(Boolean).slice(0, 20).join(' | '));
  if (ui?.some(is)) {
    tapNode(ui.find(is)); const t0 = Date.now(); let took = -1, bar = false, d = '', last = '';
    while (Date.now() - t0 < 75000) { d = mediaSession().description ?? ''; if (d !== last) { last = d; log(((Date.now() - t0) / 1000).toFixed(1), d); }
      if (d.startsWith(A.title + ',')) { took = (Date.now() - t0) / 1000; break; } await sleep(1000); }
    if (took > 0) { await sleep(1500); bar = (dump() ?? []).some((n) => label(n) === A.title && n.cy > 1800); }
    try { shot(path.join(arg('shots', here), 'radio-shot-quiet-station.png')); } catch { }
    check('2a9: a song the station does not name is known by its sound', took > 0, took > 0 ? `${d.slice(0, 80)}, ${took.toFixed(1)} s after the tap` : `still: ${d.slice(0, 80)}`);
    check('2a9: the bar shows its name', bar);
  }
  for (const l of webLog.join('').split(/\r?\n/)) if (/Radio: |Recognise: |Fingerprinting/i.test(l)) log('web:', l.trim().slice(0, 260));
  stopAll(); const failed = checks.filter((c) => !c).length; console.log(`radio --quiet: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
