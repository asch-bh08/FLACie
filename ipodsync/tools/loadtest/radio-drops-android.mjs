// Live radio on the phone through everything that goes wrong on the way (2c9, 1z8, 23 Dec), as the web's 1z-radio-drops.spec.ts: the station holds its sound back,
// freezes one listener, hangs up; the line between the phone and FLACie is held back, cut or dies without a word; the phone goes from Wi-Fi to mobile data; FLACie is
// restarted; the screen is off. Each case counts the seconds the player was not playing (its media session, read five times a second on the phone itself).
//   node squad/test/check.mjs --walk "radio-drops-android.mjs [--only cut]"      FLACie Web is .pub-dj (dotnet publish src/FLACie.Server)
//   ... --part hour      an hour of radio pressed into ten minutes, for the round before a release (4u2). Not an hour: what a listener meets in one (songs that change, two
//       advert breaks, a station that hangs up, one that freezes, one that holds its sound back, the screen off for a while) comes one after the other, at the clock's own
//       speed. What only shows after a long time (memory, a slow drift) it cannot see. Red: a stop of over 2 s, or a name or cover that stays away for over 10 s
//   ... --real paradise,kiss --minutes 30      one long listen to a real station, the first of these that sends sound here; nothing is broken on the way (1h4)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { Station, Line, freePort } from './radio-lab.mjs';
import { sh, sleep, setAdb, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, watchSession, shot } from './adbui.mjs';
import { signIn, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { judgeRadio } from './round-judge.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ADB = arg('adb', process.env.ADB || 'adb'), only = arg('only', ''), SHOTS = arg('shots', here), PKG = 'app.flacie'; setAdb(ADB);
const REAL = arg('real', '').split(',').filter(Boolean), MINUTES = Number(arg('minutes', 30)), HOUR = arg('part', '') === 'hour';
// (the station goes by the lab's name on the phone: under its own, Search had songs and albums called the same and one of those was tapped, 25 Dec)
const REAL_AT = { paradise: 'https://stream.radioparadise.com/mp3-128', kiss: 'https://live-bauerkiss.sharp-stream.com/kissdance.aac?direct=true' };
async function sends(url) { const c = new AbortController(), t = setTimeout(() => c.abort(), 10_000); try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) return false; let n = 0; for await (const b of r.body) { n += b.length; if (n > 60_000) return true; } } catch { } finally { clearTimeout(t); c.abort(); } return false; }
const kids = new Set(); process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const log = (...a) => console.log('[radio-drops]', ...a);
const waitOk = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };
// (adb without standing still: the station and the line live in this program)
const quietly = (cmd) => new Promise((ok) => spawn(ADB, ['shell', cmd], { stdio: 'ignore', windowsHide: true }).on('close', ok));

const PORT = await freePort(), WEB = await freePort(), MOCK = `http://127.0.0.1:${PORT}`, data = path.join(here, '.data-drops');
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '45'], { stdio: 'ignore', windowsHide: true }); kids.add(mock);
await waitOk(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
// the station is in the phone's own country, else Search leaves it out on purpose (23 Dec: it was British, the test phone American)
const home = /[-_]([A-Z]{2})\b/.exec(String(sh('getprop persist.sys.locale; getprop ro.product.locale', { quiet: true }) ?? ''))?.[1] ?? 'US';
const station = new Station('ffmpeg', home); await station.open();
for (const n of REAL) if (!station.real && REAL_AT[n]) { if (await sends(REAL_AT[n])) { station.real = REAL_AT[n]; log('real station:', n); } else log(`${n} sends nothing to this machine`); }
if (REAL.length && !station.real) { log('FAIL no real station sends its sound here:', REAL.join(', ')); process.exit(1); }
// the hour's programme: [seconds, what is on: the number of a library song, null = adverts, what goes wrong in its middle]
const HOURS = [[75, 3], [75, 7, 'hangs up'], [45, null], [75, 9], [75, 12, 'freezes'], [75, 15, 'holds 5 s'], [45, null], [75, 18, 'screen off'], [75, 21]], LONG = HOURS.reduce((n, h) => n + h[0], 0); let began = Infinity;
const onAir = (ms) => { let t = (ms - began) / 1000; for (const [secs, i] of HOURS) { if (t < secs) return i === null ? null : songs[i]; t -= secs; } return songs[HOURS.at(-1)[1]]; };
const songs = HOUR ? (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=30`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items.map((x) => ({ title: x.Name, artist: (x.Artists ?? [x.AlbumArtist])[0] })) : [];
if (HOUR) station.show = (sec) => { const s = onAir(station.t0 + sec * 1000); return s && `${s.artist} - ${s.title}`; };
const line = new Line(); await line.open(() => WEB, '0.0.0.0');
await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' },
  body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ services: { flacieweb: { url: `http://10.0.2.2:${line.port}` } } }) }, Client: 'ipodplayer' }) });
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
let web = null; const said = [];
async function startWeb() {
  web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, ASPNETCORE_URLS: `http://127.0.0.1:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
    FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${station.port}` } }); kids.add(web);
  web.stdout.on('data', (d) => { for (const l of String(d).split('\n')) if (/^\s+Radio:/.test(l)) said.push(`${new Date().toISOString().slice(11, 19)} ${l.trim()}`); });
  await waitOk(`http://127.0.0.1:${WEB}/healthz`);
}
async function stopWeb() { const w = web, gone = new Promise((r) => w.once('exit', r)); kids.delete(w); w.kill('SIGKILL'); await gone; }
await startWeb();

// the phone: signed in with Quick Connect (the account names FLACie Web), then the station from Search
sh('logcat -c', { quiet: true });
const stop = (what) => { shot(path.join(SHOTS, 'drops-stopped.png')); log(`FAIL ${what}:`, (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | '), said.join(' / ')); process.exit(1); };
if (!await signIn(`http://10.0.2.2:${PORT}`)) stop('signed in');
await dismissGuide(); await sleep(12000);   // the account names FLACie Web, which Search asks for the stations
const wanted = 'Lab Drops FM'; let row = null;
const isStation = (x) => label(x).toLowerCase().includes(wanted.toLowerCase()) && !/EditText/.test(x.cls);
const find = async () => { row = null; for (let i = 0; i < 3 && !row; i++) {
  tapNav('Search'); await sleep(2500);
  const u = await dumpSure(), box = u.find((x) => /EditText/.test(x.cls)) ?? u.find((x) => /^Songs, albums/.test(label(x))); if (!box) continue;
  tapAt(box.cx, box.cy); await sleep(1000); key('KEYCODE_MOVE_END'); key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12)); typeText('lab drops'); await sleep(1500); key('KEYCODE_BACK');
  row = (await waitUi((n) => n.some(isStation), 30000, 1500))?.find(isStation);
} return row; };
if (!await find()) stop('Search finds the station'); tapNode(row);

// the player's state as the phone itself sees it, all the time: 3 is playing
let state = 0, reads = 0; const changes = [];
const eye = spawn(ADB, ['shell', `while true; do dumpsys media_session | grep -o -E 'package=[a-z.]+|PlaybackState .state=[A-Z_]*[(]?[0-9]+' | grep -A1 'package=${PKG}' | tail -1; sleep 0.15; done`], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); kids.add(eye);
let rest = ''; eye.stdout.on('data', (d) => { rest += d; const l = rest.split('\n'); rest = l.pop(); for (const x of l) { const m = /state=\D*(\d+)/.exec(x); if (!m) continue; reads++; const s = Number(m[1]); if (s !== state) { state = s; changes.push([Date.now(), s]); } } });
const playing = async (ms) => { for (let i = 0; i < ms / 250 && state !== 3; i++) await sleep(250); return state === 3; };
if (!await playing(40000)) { shot(path.join(SHOTS, 'drops-not-playing.png')); log('FAIL the station plays', JSON.stringify(mediaSession()), said.join(' / ')); process.exit(1); }

const results = [];
// 1w7: how far behind the station's own sound (its burst of 10 s is the cushion). Only on the first connection
if (!REAL.length) { await sleep(6000); const t = String(sh('dumpsys media_session; cat /proc/uptime', { quiet: true })), up = Number(/\n([\d.]+) [\d.]+\s*$/.exec(t)?.[1]), now = Date.now(), pkg = /package=app\.flacie[\s\S]{0,2500}/.exec(t)?.[0] ?? '';
  const pos = Number(/position=(\d+)/.exec(pkg)?.[1]) / 1000, upd = Number(/updated=(\d+)/.exec(pkg)?.[1]) / 1000;
  log(`behind the station's own sound: ${((now - station.joinedAt) / 1000 + 10 - pos - (up - upd)).toFixed(1)} s, 10 s of it the cushion (position ${pos}, ${(up - upd).toFixed(1)} s old)`); }
/** Listens for [secs]; [wrong] happens after two seconds. At most [most] seconds without sound, and playing at the end. */
async function listen(what, secs, most, wrong, why) {
  if (only && !what.includes(only)) return;
  await playing(30000); await sleep(12000); said.length = 0; reads = 0; const joins = station.joins, t0 = Date.now(), from = state;
  await sleep(2000); void wrong(); await sleep((secs - 2) * 1000);
  const end = Date.now(); let quiet = 0, at = t0, was = from; const gaps = [];
  for (const [t, s] of [...changes.filter((c) => c[0] >= t0 && c[0] < end), [end, 0]]) { if (was !== 3 && t - at > 0) { quiet += t - at; gaps.push(`${((t - at) / 1000).toFixed(1)} s at ${((at - t0) / 1000).toFixed(0)}`); } at = t; was = s; }
  const ok = state === 3 && quiet / 1000 <= most && reads > secs; results.push(ok);
  log(`${ok ? 'PASS' : 'FAIL'} ${what}: ${(quiet / 1000).toFixed(1)} s of silence (at most ${most}) [${gaps.join(', ')}]${state === 3 ? '' : ', NOT PLAYING at the end'}, station joined again ${station.joins - joins} times, state read ${reads} times`);
  for (const l of said.slice(0, 6)) log('   ', l.slice(0, 200));
  // every silence is in the radio's own log, with its cause (1h4)
  if (why && quiet > 1000) { let l = ''; for (let i = 0; i < 20 && !why.test(l); i++) { await sleep(500); try { l = fs.readFileSync(path.join(data, 'radio-log.txt'), 'utf8').split('\n').filter((x) => /was silent for .* on the phone/.test(x)).pop() ?? ''; } catch { } }
    const said2 = why.test(l); results.push(said2); log(`${said2 ? 'PASS' : 'FAIL'} ${what}, the radio log says why: ${l || 'nothing'}`); }
}
if (REAL.length) {
  // a real listen, the screen off after the first minute, as in a pocket: not one gap, and the position went on as long as the clock
  const pos = () => mediaSession().position; setTimeout(() => quietly('input keyevent KEYCODE_SLEEP'), 60_000);
  await listen(`${station.real}, ${MINUTES} minutes`, MINUTES * 60, 0, () => { }); await quietly('input keyevent KEYCODE_WAKEUP'); log('position at the end:', pos(), 'the server said:', said.slice(-20).join(' / ') || 'nothing');
  shot(path.join(SHOTS, 'real-end.png')); log(String(sh('logcat -d', { quiet: true }) ?? '').split('\n').filter((l) => /FLACieDiag/.test(l) && /radio/i.test(l)).map((l) => l.slice(l.indexOf('FLACieDiag'))).slice(-30).join('\n'));
  console.log(`radio-drops: ${results.filter(Boolean).length} passed, ${results.filter((x) => !x).length} failed`); process.exit(results.every(Boolean) ? 0 : 1);
}
if (HOUR) {
  // Now Playing open, so its cover can be seen: the stand-in's songs have red covers, a station without a song its dark teal tile (as radio-android.mjs reads them)
  // (opened as the widget opens it: the page can't be read while the song's bars move, so the bar was not found and no cover was ever seen, 31 Dec)
  sh(`am start -a app.flacie.action.NOW_PLAYING -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(4000); shot(path.join(SHOTS, 'hour-now-playing.png'));
  const looks = []; let dark = false, last = '', from = 0; const cover = () => new Promise((ok) => { let n = 0; const o = [], p = spawn(ADB, ['exec-out', 'screencap'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }), t = setTimeout(() => p.kill('SIGKILL'), 15000);
    p.stdout.on('data', (d) => { o.push(d); n += d.length; }); p.on('close', () => { clearTimeout(t); const b = Buffer.concat(o), w = n > 16 ? b.readUInt32LE(0) : 0, h = w ? b.readUInt32LE(4) : 0, head = n - w * h * 4; if (!w || head < 12 || head > 16) return ok(null);
      const c = [0, 0, 0]; let k = 0; for (let x = Math.round(w * .35); x < w * .65; x += 8) for (let y = Math.round(h * .28); y < h * .42; y += 8, k++) for (let i = 0; i < 3; i++) c[i] += b[head + (y * w + x) * 4 + i]; ok(c.map((v) => Math.round(v / k))); }); });
  const t0 = Date.now(), at = (t) => ((t - t0) / 1000).toFixed(0).padStart(4); began = t0; from = t0; reads = 0; const joins = station.joins;
  const end = watchSession((m, t) => { const d = m.description ?? ''; looks.push({ t, d, cover: null }); if (d !== last) { last = d; log(at(t), 's', d); } });
  let t = 0; for (const [secs, i, wrong] of HOURS) { const mid = (t + 40) * 1000; log(at(t0 + t * 1000), 's the station:', i === null ? 'adverts' : songs[i].title, wrong ?? ''); t += secs;
    if (wrong) setTimeout(async () => { log(at(Date.now()), 's the station', wrong); if (wrong === 'hangs up') station.hangUp(); if (wrong === 'freezes') station.freeze(); if (wrong === 'holds 5 s') station.hold(5);
      if (wrong === 'screen off') { dark = true; await quietly('input keyevent KEYCODE_SLEEP'); await sleep(25000); await quietly('input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard'); await sleep(4000); dark = false; } }, mid); }
  let seenAs = ''; while (Date.now() - t0 < LONG * 1000) { const when = Date.now(), was = dark, c = was ? null : await cover(); if (c && !was && !dark) { const red = c[0] > 60 && c[0] > c[1] * 1.8 && c[0] > c[2] * 1.4, now = red ? 'a cover' : 'no cover'; looks.push({ t: when, d: null, cover: red }); if (now !== seenAs) { seenAs = now; log(at(when), 's', now, c.join(',')); if (!red) shot(path.join(SHOTS, `hour-no-cover-${at(when).trim()}.png`)); } } await sleep(2500); }
  end(); const to = Date.now(), r = judgeRadio({ changes: [[t0 - 1, 3], ...changes.filter((c) => c[0] >= t0)], from, to, looks, said: (ms) => onAir(ms)?.title ?? null }); shot(path.join(SHOTS, 'hour-end.png'));
  if (reads < LONG) r.bad.push(`the player was read only ${reads} times in ${LONG} s`); if (station.joins === joins) r.bad.push('the station hung up and nobody joined it again: nothing went wrong on the way');
  log(`${(LONG / 60).toFixed(0)} minutes: ${(r.quiet / 1000).toFixed(1)} s without sound in all, joined again ${station.joins - joins} times, state read ${reads} times, name ${r.seen.name} and cover ${r.seen.cover} times`); for (const l of said.slice(-12)) log('   ', l.slice(0, 200));
  for (const b of r.bad) log('FAIL', b); if (!r.bad.length) log('PASS an hour of radio in ten minutes: no stop, the name and the cover stayed');
  console.log(`radio-drops: ${r.bad.length ? 0 : 1} passed, ${r.bad.length} failed`); process.exit(r.bad.length ? 1 : 0);
}
await listen('station held 5 s', 25, 0.5, () => station.hold(5));
await listen('station held 10 s', 30, 2.5, () => station.hold(10));
await listen('station held 20 s', 42, 13, () => station.hold(20), /the station sent nothing for/);
await listen('station frozen', 25, 0.5, () => station.freeze());
await listen('station hung up', 25, 0.5, () => station.hangUp());
// 4t6 (31 Dec): it stops again and again; each stop took some of the sound in hand for good, until every next one was a silence
const again = async (times, every, wrong) => { for (let i = 0; i < times; i++) { wrong(); await sleep(every * 1000); } station.old = 10; };
await listen('station held 15 s', 38, 8, () => station.hold(15));
await listen('station held 30 s', 54, 23, () => station.hold(30));
await listen('station ends every 8 s', 52, 0.5, () => again(6, 8, () => station.hangUp()));
await listen('station pauses 4 s again and again', 52, 0.5, () => { station.old = 0; return again(5, 9, () => station.pause(4)); });
await listen('station freezes again and again', 55, 0.5, () => { station.old = 0; return again(4, 12, () => station.freeze()); });
await listen('line held 5 s', 25, 0.5, () => line.hold(5));
await listen('line held 10 s', 30, 2.5, () => line.hold(10));
await listen('line held 20 s', 42, 13, () => line.hold(20), /the line to the listener/);
await listen('line cut 5 s', 30, 2.5, () => line.lose(5));
await listen('line cut 20 s', 45, 15, () => line.lose(20));
await listen('line dead, another network', 30, 2.5, () => line.die());
await listen('phone from Wi-Fi to mobile data', 40, 2.5, () => quietly('svc wifi disable'));
await quietly('svc wifi enable'); await sleep(8000);
await listen('FLACie restarted', 50, 8, async () => { await stopWeb(); await sleep(4000); await startWeb(); });
await quietly('input keyevent KEYCODE_SLEEP');
await listen('screen off, hung up, line cut 5 s', 45, 2.5, async () => { station.hangUp(); await sleep(12000); await line.lose(5); });
await quietly('input keyevent KEYCODE_WAKEUP');
const lc = String(sh('logcat -d', { quiet: true }) ?? ''); log(lc.split('\n').filter((l) => /FLACieDiag/.test(l) && /radio/i.test(l)).map((l) => l.slice(l.indexOf('FLACieDiag'))).slice(-40).join('\n'));
shot(path.join(SHOTS, 'drops-end.png'));
const bad = results.filter((x) => !x).length; console.log(`radio-drops: ${results.length - bad} passed, ${bad} failed`); process.exit(bad || !results.length ? 1 : 0);
