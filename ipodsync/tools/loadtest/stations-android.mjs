// FLACie's own live stations on the phone (owner, 16 Dec, queue 1v1, 1w2), end to end on the emulator beside a real FLACie Web: the wall of big tiles, landing on the
// same second as someone already listening, votes both ways with the 20 seconds, pause and rejoin, a private copy; with shots, and at 360 and 320 dp.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, openSongs, openSignIn } from './adbui.mjs';

// a port of its own: the fit tool and other walks use 5391 too, and this one once joined their server's stations
const free = () => new Promise((ok) => { const s = http.createServer(); s.listen(0, '0.0.0.0', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 0)) || await free(), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/stations'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[stations]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. Kokoro's stand-in: every line is the same real clip, made as slowly as the real one
  const clip = fs.readFileSync(path.join(here, 'dj-voice-sample.mp3'));
  let said = 0;
  const voice = http.createServer((req, res) => { if (req.url === '/healthz') { req.resume(); return res.end('ok'); } /* at once, as the real voice: FLACie Web waits 3 s for it */ req.resume(); req.on('end', () => setTimeout(() => { said++; res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': clip.length }); res.end(clip); }, VOICE_MS)); }).listen(VOICE, '127.0.0.1');

  // 3. FLACie Web with the DJ: Kokoro's voice (no Cloudflare), its own data folder
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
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
  const step = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  const results = []; const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); return ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const tapWord = async (re, below = 0) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > below), 12000, 700) ?? []).filter((y) => re.test(label(y)) && y.cy > below).pop(); if (n) tapNode(n); return !!n; };
  // the second listener: the same server, another device (what the web or a second phone does)
  const other = async (id, act, q = {}) => (await fetch(`${WEBURL}/api/stations/${id}/${act}?${new URLSearchParams({ p: 'other', ...q })}`, { method: 'POST', headers: TOKEN })).json();
  const hear = () => { const m = mediaSession(); return { title: (m.description ?? '').split(',')[0], playing: m.state === 3 }; };
  const on = async (title, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(400)) if (hear().title === title) return true; return false; };

  // Radio, from the Library (3r8); its row of live stations, then the whole wall
  await tapWord(/^Library$/, 1900); await sleep(2000); let way = null;
  for (let i = 0; i < 8 && !way; i++) { way = (dump() ?? []).find((x) => /^Stations from your music/.test(label(x)) && x.cy > 250 && x.cy < 1850); if (!way) { sh('input swipe 540 1500 540 900 400'); await sleep(900); } }
  check('the Library has Radio (3s5)', !!way); shot(path.join(SHOTS, '0-library.png')); if (way) tapNode(way); await sleep(5000); step('1-radio');
  check('Radio has the live stations', texts().includes('Live stations'));
  // (the tuner with its presets and the picked kind's own list stand over the live stations: their row is further down)
  for (let i = 0; i < 10 && !texts().some((x) => /^See all \d+$/.test(x)); i++) { sh('input swipe 540 1500 540 800 500'); await sleep(900); }
  check('See all opens the wall', await tapWord(/^See all \d+$/)); await sleep(3500); step('2-wall');
  const tiles = (dump() ?? []).filter((x) => /On now: /.test(label(x)) || /On now: /.test(x.desc || ''));
  check('big tiles say what is on now', tiles.length >= 3, (tiles[0]?.desc || label(tiles[0] ?? {})) + ' x' + tiles.length);
  const all = await (await fetch(`${WEBURL}/api/stations`, { headers: TOKEN })).json();
  const name = (tiles[0].desc || label(tiles[0])).split('.')[0], st = all.find((x) => x.name === name);
  // They stay: heard from every 3 s by a thread of their own. The walk's looks at the screen stop its own clock for many seconds each, and a listener gone
  // for 15 s is not counted: the phone's Next then had nobody to ask (26 Dec, "asked: nothing"). Asked without a turn, so the answer comes at once.
  new Worker(`const { workerData: d } = require('node:worker_threads'); setInterval(() => fetch(d.url, { method: 'POST', headers: d.headers }).catch(() => { }), 3000);`,
    { eval: true, workerData: { url: `${WEBURL}/api/stations/${st.id}/beat?p=other`, headers: TOKEN } }).unref();
  // Joined with most of the song still to come: joined 14 s before its end, the station had turned before the phone was looked at (26 Dec, Song 94 / Song 134),
  // and a request to skip is dropped with its song. Every station song is 140 s or longer, so this is never a long wait.
  for (;;) { const l = await other(st.id, 'look', { p: 'watcher' }); const left = l.song.durationMs - l.positionMs; if (left >= 130_000) break; log(`waiting ${Math.ceil(left / 1000)} s for the next song`); await sleep(left + 500); }
  // someone is listening already: the phone lands where they are
  let o = await other(st.id, 'beat'); // (Android is asked for more reading time, which FLACie follows: a message's 2.5 s is less than one look at the screen here)
  const time = (ms) => sh(`settings put secure accessibility_non_interactive_ui_timeout_ms ${ms}`, { quiet: true });
  time(15000); tapNode(tiles[0]); check('it says which station is on (3s5)', !!await waitUi((n) => n.some((x) => label(x) === `${name} is on`), 14000, 300)); time(0); for (let i = 0; i < 30 && !hear().playing; i++) await sleep(400); step('3-joined');
  o = await other(st.id, 'beat', { turn: o.turn, shown: 0 }); let h = hear();
  check('the phone plays the station’s song', h.title === o.song.title && h.playing, `${h.title} / ${o.song.title}`);
  // the player's own place right now: the session says it as it was at its last change, so the phone's clock is added on
  const pos = async () => {
    const t = sh('dumpsys media_session; cat /proc/uptime', { quiet: true }); const at = Date.now(), m = /PlaybackState \{state=(?:\w+\()?3[\s\S]{0,40}?position=(\d+)[\s\S]*?updated=(\d+)/.exec(t), up = /(\d+\.\d+) \d+\.\d+\s*$/.exec(t.trim());
    const s = await other(st.id, 'look', { p: 'watcher' }); return [m && up ? Number(m[1]) + Number(up[1]) * 1000 - Number(m[2]) + (Date.now() - at) : -1, s.positionMs];
  };
  { const [p, s] = await pos(); check('at the same second', p > 0 && Math.abs(p - s) < 2500, `phone ${(p / 1000).toFixed(1)} s, station ${(s / 1000).toFixed(1)} s`); }
  let t = texts(); check('Now Playing says LIVE and who listens', t.some((x) => x.includes('LIVE') && x.includes(name) || x === `Live station, ${name}`) && t.some((x) => / and .*listening$/.test(x)), t.slice(0, 20).join(' | '));
  // Previous does nothing; Next asks the other one
  // (looking at the screen takes so long here that the other one is gone by now, and alone the phone just skips: it is heard from again first)
  await other(st.id, 'beat', { turn: o.turn, shown: 0 }); await waitUi((n) => n.some((x) => / and .*listening$/.test(label(x))), 15000, 500); await other(st.id, 'beat', { turn: o.turn, shown: 0 });
  await tapWord(/^Ask to skip$/); await sleep(2500); step('4-asked');
  o = await other(st.id, 'beat', { turn: o.turn, shown: 0 }); check('Next is a request', o.ask?.kind === 'skip' && hear().title === o.song.title, `asked: ${o.ask?.kind ?? 'nothing'}; there: ${o.people?.join(', ')}; ${hear().title} / ${o.song?.title}`);
  check('it says who it waits for', texts().some((x) => /^Waiting for .* 1 of 2$/.test(x)));
  other(st.id, 'beat', { turn: o.turn, shown: o.ask?.id ?? 0 }); await sleep(4000); step('5-countdown');
  check('20 seconds run once the other has it', texts().some((x) => /Skip anyway in \d+ s/.test(x)), texts().filter((x) => /anyway/.test(x)).join());
  const want = o.next[0].title; await other(st.id, 'answer', { ask: o.ask?.id ?? 0, yes: 'true' });
  check('their yes moves the phone on', await on(want), `${hear().title} / ${want}`); await sleep(3000); step('6-skipped');
  // the other one asks: the card, and a no
  o = await other(st.id, 'skip'); check('their request is a card', !!await waitUi((n) => n.some((x) => /wants to skip this song/.test(label(x))), 9000, 700)); step('7-card');
  await tapWord(/^Keep it$/); await sleep(1500); o = await other(st.id, 'beat'); check('Keep it keeps it', !o.ask && hear().title === want && !texts().some((x) => /wants to skip/.test(x)));
  // pause leaves the vote; play rejoins where the station is
  o = await other(st.id, 'beat'); await tapWord(/^Pause$/); await sleep(6000); step('8-paused'); o = await other(st.id, 'beat', { turn: 0 });
  check('paused, it no longer counts', o.people.length === 1 && texts().some((x) => /^Paused\. The station plays on/.test(x)), o.people.join());
  o = await other(st.id, 'skip'); await tapWord(/^Play$/); check('play rejoins at the new song', await on(o.song.title), `${hear().title} / ${o.song.title}`);
  // a private copy: its skips move only itself
  await sleep(2500); await tapWord(/^Go private$/); await sleep(3000); step('9-private'); await tapWord(/^Ask to skip$|^Next$/, 1200); await sleep(4000);
  const s2 = await other(st.id, 'beat', { turn: 0 }); h = hear(); check('a private copy skips alone', h.title !== s2.song.title && s2.people.length === 1 && texts().some((x) => /^Private, just you/.test(x)), `${h.title} / ${s2.song.title}`);
  await tapWord(/^Join everyone$/); check('and goes back to everyone', await on(s2.song.title)); await sleep(2000);
  { const ok = find(dump() ?? [], /^OK$/); if (ok) tapNode(ok); }
  // narrow screens: nothing cut off (the owner's 320 / 360 dp rule), the player and the wall
  const lc = String(sh('logcat -d', { quiet: true }) ?? ''); fs.writeFileSync(path.join(SHOTS, 'logcat.txt'), lc);
  for (const [d, w] of [[480, 360], [540, 320]]) {
    sh(`wm density ${d}`); await sleep(3500); step(`10-np-${w}`);
    check(`${w} dp: the player still says who listens, with all its buttons`, ['Pause', 'Ask to skip'].every((x) => texts().includes(x)) && texts().some((x) => /listening$/.test(x)));
    { const u = dump() ?? [], i = find(u, /^Invite$/), g = find(u, /^Go private$/); check(`${w} dp: Invite and Go private share a row, so the cover keeps its room (4t1)`, !!i && !!g && Math.abs(i.cy - g.cy) < 30, i && g ? `${i.cy} and ${g.cy}` : 'not both there'); }
  }
  key('KEYCODE_BACK'); await sleep(2000); step('11-wall-320'); sh('wm density reset'); await sleep(2500);
  // a song put on by hand leaves the station, and tells it so
  const nav = (dump() ?? []).find((x) => label(x).toLowerCase() === 'library' && x.cy >= 1900); if (nav) tapNode(nav); await sleep(1800);
  // (Songs stands at the foot of the Library: not found, this once tapped the station's own song's name on the Library page and nothing else was ever put on)
  const songs = await openSongs(); const was = hear().title;
  const row = songs ? (dump() ?? []).find((n) => /^Song \d+$/.test(label(n)) && label(n) !== was && n.cy > 700 && n.cy < 1800) : null; if (row) tapAt(500, row.cy); await sleep(5000);
  // (how long it took is said: late on a busy emulator and never told are two different things, and this once looked only at one moment)
  let gone; const tapped = Date.now(); do { gone = await other(st.id, 'beat', { turn: 0 }); if (gone.people.length === 1 && row && hear().title === label(row)) break; await sleep(500); } while (Date.now() - tapped < 10_000);
  check('playing something else leaves the station', !!row && hear().title === label(row) && gone.people.length === 1, `${hear().title}, ${gone.people.join()}, ${5 + Math.round((Date.now() - tapped) / 1000)} s after the tap`); step('12-left');
  const bad = results.filter((x) => !x).length; console.log(`stations: ${results.length - bad} passed, ${bad} failed`);
  voice.close(); stopAll(); process.exit(bad ? 1 : 0);
}
main().catch((e) => { try { sh('wm density reset'); } catch { } console.log('FAIL ' + e.stack); console.log('stations: 0 passed, 1 failed'); stopAll(); process.exit(1); });
