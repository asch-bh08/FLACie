// From the finger to the sound (4i2): a song tapped in the Songs list, and Next, on a line with nothing in the way, one far away and a weak one. Numbers, and FAIL only when a song never played.
//   node squad/test/check.mjs --walk "tap-sound-android.mjs --line far" --no-wait
//   beside a release on one emulator: "page-android.mjs --run tap-sound-android.mjs --line far --old v1.0.0-b149.111"
// How: Android says when the finger came up (its own list of touches) and when the song's first moment was (the media session: when its place was written down, less the place). No
// looking again and again from here, which would only measure this machine. Next goes in as a headset's key.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, shot, dump, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, tapNav } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/tap-sound'), LINES = arg('line', 'fast,far').split(','), ROUNDS = Number(arg('rounds', 2)), SKIPS = Number(arg('skips', 8)), ITEMS = arg('items', '3000');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// a lossless song of three minutes and a half, about as big as a real one
const song = path.join(os.tmpdir(), 'tap-sound.flac');
const made = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'anoisesrc=d=210:c=brown:a=0.4:r=44100', '-ac', '2', '-sample_fmt', 's16', song], { encoding: 'utf8' });
if (made.status !== 0) { console.log(`FAIL cannot measure: no song could be made (${made.error?.message ?? made.stderr})`); process.exit(2); }
console.log(`the song: ${(fs.statSync(song).size / 1e6).toFixed(1)} MB, ${Math.round(fs.statSync(song).size * 8 / 210 / 1000)} kbps`);
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', ITEMS, '--audio', song], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
requireEmulator(); await requireMock(MOCK);

let failed = 0; const fail = (t) => { failed++; console.log('FAIL ' + t); shot(path.join(SHOTS, `fail-${failed}.png`)); };
const median = (l) => { const s = [...l].sort((a, b) => a - b); return s.length ? Math.round(s.length % 2 ? s[s.length >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
/** The session's own words: state, the song, and the moment its sound began (on the phone's clock). */
function session() {
  const t = String(sh('dumpsys media_session', { quiet: true })), m = /package=app\.flacie[\s\S]{0,3000}/.exec(t)?.[0] ?? '';
  const s = /PlaybackState \{state=(?:\w+\()?(\d+)\)?, position=(\d+)[^}]*?updated=(\d+)/.exec(m);
  return { state: Number(s?.[1] ?? -1), began: s ? Number(s[3]) - Number(s[2]) : 0, title: /description=(Song \d+)/.exec(m)?.[1] ?? '' };
}
const clock = () => Math.round(Number(String(sh('cat /proc/uptime', { quiet: true })).split(' ')[0]) * 1000);
/** When the last finger came up, on the phone's clock; [from]: none before it counts. */
function fingerUp(from) {
  const ups = [...String(sh("dumpsys input | grep -E 'MotionEvent.*action=UP'", { quiet: true })).matchAll(/eventTime=(\d+)/g)].map((x) => Number(x[1])).map((n) => n > 1e12 ? n / 1e6 : n).filter((n) => n >= from);
  return ups.length ? Math.max(...ups) : 0;
}
/** Waits for a song that began after [from] and is not [not]. */
async function heard(from, not, ms = 25_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(400)) { const s = session(); if (s.state === 3 && s.began >= from - 50 && s.title && s.title !== not) return s; }
  return null;
}
const pause = async () => { sh('cmd media_session dispatch pause', { quiet: true }); await sleep(1200); };
const rows = () => { const n = dump() ?? [], nav = Math.min(...n.filter((x) => /^library$/i.test(label(x)) && x.cy > 1900).map((x) => x.y1), 2150); return n.filter((x) => /^Song \d+$/.test(label(x)) && x.cy > 650 && x.cy < nav - 230).sort((a, b) => b.cy - a.cy); };
const stats = async () => (await fetch(`${MOCK}/__stats`)).json(), out = [];

if (!await signIn(DEVICE_MOCK)) { fail('signed in'); process.exit(1); }
await sleep(20_000);   // the library comes in
for (let i = 0; i < 4 && !rows().length; i++) { tapNav('Library'); await sleep(2500); await openSongs(); }
if (!rows().length) { fail('the Songs list opens'); process.exit(1); }
// (the first song of all wakes the player and brings in the mini bar: not counted)
{ const r = rows().at(-1); sh(`input tap 480 ${r.cy}`); await heard(0, ''); await sleep(4000); await pause(); }

for (const line of LINES) {
  await fetch(`${MOCK}/__config?connect=0&kbps=0`); await fetch(`${MOCK}/__profile?name=${line}`);
  const taps = [], nexts = [], miss = { up: 0 }; await fetch(`${MOCK}/__reset`);
  for (let k = 0; k < ROUNDS; k++) {
    await pause(); for (let j = 0; j < 3; j++) { sh('input swipe 480 1500 480 800 250'); await sleep(500); } await sleep(1500);
    // from the bottom up: the song above the one playing is never one that was fetched ahead
    const list = rows(); if (!list.length) { fail(`${line}: no songs on the screen to tap`); continue; }
    for (const r of list) {
      const was = session().title, from = clock(); sh(`input tap 480 ${r.cy}`); await sleep(1500);
      const up = fingerUp(from); if (!up) miss.up++; const s = await heard(up || from, was);
      if (!s) fail(`${line}: ${label(r)} tapped, never heard`); else if (s.title !== label(r)) console.log(`  (tapped ${label(r)}, ${s.title} plays: not counted)`); else if (up) taps.push(Math.round(s.began - up));
      await sleep(2500);
    }
  }
  const a = await stats(); await fetch(`${MOCK}/__reset`);
  // Next, a few seconds into each song: somebody looking for the right one
  for (let k = 0; k < SKIPS; k++) {
    const was = session().title, t = /T=(\d+)/.exec(String(sh('read a b < /proc/uptime; cmd media_session dispatch next; echo T=${a%.*}${a#*.}', { quiet: true })))?.[1], from = Number(t) * 10; const s = await heard(from, was);
    if (!s) fail(`${line}: Next from ${was}, never heard`); else nexts.push(Math.round(s.began - from));
    await sleep(3000);
  }
  const b = await stats(), mb = (x) => (x.streamBytes / 1e6).toFixed(0);
  if (miss.up) console.log(`  (${miss.up} taps Android did not write down: not counted)`);
  out.push(`${line}: tap to sound ${median(taps)} ms (${taps.length}: ${taps.join(' ')})`, `${line}: Next to sound ${median(nexts)} ms (${nexts.length}: ${nexts.join(' ')})`, `${line}: songs sent ${mb(a)} MB for ${taps.length} taps, ${mb(b)} MB for ${nexts.length} Nexts; streams ${a.streamsOpened}+${b.streamsOpened}, new connections ${a.connections}+${b.connections}`);
  console.log(out.slice(-3).join('\n')); shot(path.join(SHOTS, `${line}.png`));
}
fs.writeFileSync(path.join(SHOTS, 'log.txt'), String(sh('logcat -d -s FLACie FLACieGate TapSound', { quiet: true })));
console.log(`tap-sound: ${out.length / 3} lines measured, ${failed} failed`); process.exit(failed || !out.length ? 1 : 0);
