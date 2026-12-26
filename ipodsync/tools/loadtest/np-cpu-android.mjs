// What Now Playing costs, exactly: the CPU time each thread used (from the kernel's own counters, not top's snapshots) and the frames drawn, for two
// or more builds in turn on the same emulator (22 Dec: the smoke's five readings said b149.111 was slower, too noisily to find out why).
//   set NPCPU_APKS=a.apk,b.apk (and NPCPU_ROUNDS, NPCPU_SECS), then heavy.ps1 … run-android.ps1 -Apk <first.apk> -Driver np-cpu-android.mjs
// Run it with nothing else on. Prints a table per build: % of one core in each state, frames a second, the busiest threads.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, find, label, tapAt, tapNode, key, mediaSession, shot } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : process.env['NPCPU_' + k.toUpperCase()] ?? d; };
const here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8297)), SECS = Number(arg('secs', 40));
const APKS = String(arg('apks', '')).split(',').filter(Boolean), ROUNDS = Number(arg('rounds', 2)), SHOTS = arg('shots', '.');
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', String(arg('items', 10000)), '--streamms', '1500'], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
mock.on('exit', (c, sig) => console.log(`the test server ended: ${c ?? sig}`));
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(`http://127.0.0.1:${PORT}`);
// on GitHub (check.mjs --walk "np-cpu-android.mjs --against b149.110"): the build made there and that released beta
if (arg('against')) {
  const old = arg('against'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'np-cpu-')), file = path.join(dir, `${old}.apk`);
  const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/v1.0.0-${old}/FLACie-1.0-${old}.apk`); if (!r.ok) { console.log(`${old} could not be fetched: ${r.status}`); process.exit(1); }
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); const now = path.join(dir, 'now.apk'); fs.copyFileSync(path.join('/tmp/apk', fs.readdirSync('/tmp/apk').find((f) => f.endsWith('.apk'))), now); APKS.push(now, file);
}

/** CPU ticks (hundredths of a second) by thread name, and the frames drawn so far. */
const read = () => {
  const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(/\s+/)[0], by = {};
  const up = Number(sh('cat /proc/uptime', { quiet: true }).split(' ')[0]);
  for (const l of sh(`cat /proc/${pid}/task/*/stat 2>/dev/null`, { quiet: true }).split('\n')) {
    const m = /^\d+ \((.*)\) \S (.*)$/.exec(l.trim()); if (!m) continue; const f = m[2].split(' ');
    const n = m[1].replace(/[-_ ]?\d+$/, ''); by[n] = (by[n] ?? 0) + Number(f[10]) + Number(f[11]);
  }
  return { up, by, frames: Number(/Total frames rendered: (\d+)/.exec(sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }))?.[1] ?? 0) };
};
async function measure(secs) {
  const a = read(); await sleep(secs * 1000); const b = read(), t = b.up - a.up;
  const rows = Object.keys(b.by).map((n) => [n, Math.max(0, b.by[n] - (a.by[n] ?? 0)) / t]).sort((x, y) => y[1] - x[1]);
  return { all: rows.reduce((s, r) => s + r[1], 0), fps: (b.frames - a.frames) / t, top: rows.slice(0, 6).map((r) => `${r[0]} ${r[1].toFixed(1)}`).join(', ') };
}
const nav = async (n) => { const x = (dump() ?? []).find((q) => label(q) === n && q.cy >= 2000); if (x) tapNode(x); await sleep(1500); };

const all = {};
for (let r = 0; r < ROUNDS; r++) for (const apk of APKS) {
  const name = path.basename(apk).replace(/\.apk$/, ''), say = (state, m) => { (all[name] ??= {}); (all[name][state] ??= []).push(m); console.log(`${name} round ${r + 1} ${state}: ${m.all.toFixed(1)} % of a core, ${m.fps.toFixed(1)} frames/s  [${m.top}]`); };
  adb(['uninstall', PKG], { quiet: true }); adb(['install', '-r', apk], { timeout: 300000 }); await signIn(`http://10.0.2.2:${PORT}`);
  const row = () => (dump() ?? []).find((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 2000);
  const songs = async () => { await nav('Library'); let c = null; for (let i = 0; i < 6 && !(c = find(dump() ?? [], /^Songs$/)); i++) { sh('input swipe 500 1600 500 900 300'); await sleep(700); } if (c) tapNode(c); await sleep(4000); };
  await songs(); await sleep(20000);   // the first sync and the covers are done
  let first = null; for (let i = 0; i < 8 && !(first = row()); i++) { shot(path.join(SHOTS, `norow-${name}-${r + 1}-${i}.png`)); if (i % 3 === 2) await songs(); await sleep(4000); }
  if (!first) { console.log(`${name}: no song in the list, on screen: ${(dump() ?? []).map(label).filter(Boolean).slice(0, 30).join(' | ')}`); process.exit(1); }
  tapAt(500, first.cy); await sleep(8000);
  say('list, playing', await measure(SECS / 2));
  // the bar by its own name, and nothing is measured unless Now Playing is really there: a tap by place landed on a half hidden row of the list above
  // the bar, so on 22 Dec the list was measured four times under Now Playing's name
  const isOpen = () => !!find(dump() ?? [], /^Seek/);
  for (let i = 0; i < 4 && !isOpen(); i++) { const bar = find(dump() ?? [], /\. Open Now Playing/); if (bar) tapNode(bar); await sleep(4000); }
  if (!isOpen()) { shot(path.join(SHOTS, `notopen-${name}-${r + 1}.png`)); console.log(`FAIL ${name}: Now Playing did not open, nothing measured`); process.exit(1); }
  await sleep(4000);
  say('Now Playing', await measure(SECS)); shot(path.join(SHOTS, `np-${name}-${r + 1}.png`));
  // its Lyrics page, the one whose ground moves with the music
  { const ly = find(dump() ?? [], /^Lyrics/); if (ly) { tapNode(ly); await sleep(5000); say('Lyrics page', await measure(SECS / 2)); shot(path.join(SHOTS, `lyrics-${name}-${r + 1}.png`)); }
    for (let i = 0; i < 3 && !isOpen(); i++) { key('KEYCODE_BACK'); await sleep(2000); } if (ly) { const back = find(dump() ?? [], /^Back to the cover$/); if (back) { tapNode(back); await sleep(2000); } } }
  // Next, twenty times: what every new song costs
  sh('logcat -c', { quiet: true }); await fetch(`http://127.0.0.1:${PORT}/__reset`);
  for (let i = 0; i < 20; i++) { key('KEYCODE_MEDIA_NEXT'); await sleep(700); }
  // and how long until the last one is heard: its place moves on
  { const t0 = Date.now(), at = () => Number(/state=PlaybackState \{state=[^,]*, position=(\d+)/.exec(/package=app\.flacie[\s\S]{0,2500}/.exec(sh('dumpsys media_session', { quiet: true }))?.[0] ?? '')?.[1] ?? -1);
    let ready = null; while (Date.now() - t0 < 90000 && ready === null) { if (mediaSession().state === 3 && at() >= 0) ready = Date.now() - t0; else await sleep(500); }
    const q = await (await fetch(`http://127.0.0.1:${PORT}/__stats`)).json(); (all[name] ??= {}); (all[name].ready ??= []).push(ready);
    console.log(`${name} round ${r + 1} the song after 20 skips plays: ${ready === null ? 'NOT within 90 s' : ready + ' ms'} (state ${mediaSession().state}, streams ${q.streamsOpened} opened, ${q.streamsAborted} aborted)`);
    if (ready === null || ready > 5000) { fs.writeFileSync(path.join(SHOTS, `skips-${name}-${r + 1}.txt`), sh('logcat -d -v time', { quiet: true }).split('\n').filter((l) => /flacie|FLACie|Exo|MediaCodec|AudioTrack|ActivityManager/i.test(l)).slice(-900).join('\n')); shot(path.join(SHOTS, `skips-${name}-${r + 1}.png`)); } }
  say('after 20 skips', await measure(SECS)); key('KEYCODE_MEDIA_PAUSE'); await sleep(3000);
  if (mediaSession().state !== 2 || !isOpen()) { console.log(`FAIL ${name}: not paused on Now Playing (state ${mediaSession().state})`); process.exit(1); }
  say('paused', await measure(SECS)); console.log(`  playing at the end: ${mediaSession().description}`);
}
console.log('\nmean over the rounds, % of a core (frames/s)');
console.log('ready after 20 skips, ms: ' + Object.keys(all).map((n) => `${n}: ${(all[n].ready ?? []).join(', ')}`).join('   '));
for (const s of ['list, playing', 'Now Playing', 'Lyrics page', 'after 20 skips', 'paused']) console.log(`${s.padEnd(16)} ${Object.keys(all).map((n) => { const l = all[n][s] ?? [], m = (k) => l.reduce((q, x) => q + x[k], 0) / (l.length || 1); return `${n}: ${m('all').toFixed(1)} (${m('fps').toFixed(1)})`; }).join('   ')}`);
process.exit(0);
