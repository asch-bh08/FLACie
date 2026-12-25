// This phone app against an older beta, on one emulator, in turns (3y8): opening, scrolling Songs, processor time and memory, by run-android.mjs.
//   check.mjs --walk "compare-android.mjs" "compare-android.mjs --order old,new" --no-wait     (two machines, opposite orders: a machine that slows down shows)
//   --old v1.0.0-b149.82   the release to compare with (15 Dec, just before the speed work); --new <apk>: else the one the walk was given; --scenarios as run-android.mjs
// The numbers stand on the run's own page as notices: name, old, new. An emulator without a graphics card is slower than a phone: compare the columns.
// It fails only when a number is missing for the new build or it crashed, not for being slower: that is for a person to judge.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, setAdb } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ADB = arg('adb', ''), SHOTS = arg('shots', '/tmp/shots'), OLD = arg('old', 'v1.0.0-b149.82'), ORDER = arg('order', 'new,old').split(','), SCEN = arg('scenarios', 'first-sync,cold-start,scrolling,idle,np-memory');
if (!/^v[0-9a-z.-]+$/.test(OLD) || ORDER.some((o) => o !== 'old' && o !== 'new')) { console.log('FAIL not a release or an order: ' + OLD + ' ' + ORDER); process.exit(1); }
setAdb(ADB); requireEmulator(); fs.mkdirSync(SHOTS, { recursive: true });
const dir = '/tmp/apk', apks = { new: arg('new', fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.apk')).map((f) => path.join(dir, f))[0] : ''), old: path.join(SHOTS, '..', 'old.apk') };
if (!apks.new) { console.log('FAIL no build to measure: --new <apk>'); process.exit(1); }
const r = await fetch(`https://github.com/asch-bh08/FLACie/releases/download/${OLD}/FLACie-${OLD.replace(/^v(\d+\.\d+)\.\d+/, '$1')}.apk`);
if (!r.ok) { console.log(`FAIL ${OLD} could not be fetched: ${r.status}`); process.exit(1); }
fs.writeFileSync(apks.old, Buffer.from(await r.arrayBuffer()));

const WHAT = { 'opens, middle of 3 (ms)': (s) => s['cold-start']?.medianMs, 'first songs sent after signing in (ms)': (s) => s['first-sync']?.server?.firstItemsPageMs, 'whole library sent (ms)': (s) => s['first-sync']?.server?.lastItemsPageMs, 'whole library in (ms)': (s) => s['first-sync']?.timeToAllSongsMs, 'scrolling Songs, middle frame (ms)': (s) => s.scrolling?.frames?.p50Ms,
  'scrolling Songs, slowest tenth (ms)': (s) => s.scrolling?.frames?.p90Ms, 'scrolling Songs, late frames (%)': (s) => s.scrolling?.frames?.jankyPct, 'processor, list with a song on (%)': (s) => s.idle?.['list-playing']?.cpuPct,
  'processor, Now Playing (%)': (s) => s.idle?.['np-playing']?.cpuPct, 'processor, in the pocket, paused (%)': (s) => s.idle?.['background-paused']?.cpuPct, 'memory, Now Playing (MB)': (s) => s['np-memory']?.pssMb };
// Android Auto: the app asks itself for its lists as a car does (BrowseProbe, in both builds) and logs how long each took. The library is on the phone by then
const CAR = ['home', 'playlists', 'albums', 'artists'], sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function car(which) {
  for (let i = 0; i < 2; i++) {
    adb(['shell', 'am force-stop app.flacie'], { quiet: true }); await sleep(1500); adb(['logcat', '-c'], { quiet: true });
    adb(['shell', 'am start -n app.flacie/com.ipodemu.ui.MainActivity --ez browseprobe true'], { quiet: true });
    let log = ''; for (let k = 0; k < 30 && !/probe (done|failed)/.test(log); k++) { await sleep(2000); log = String(adb(['logcat', '-d', '-s', 'FLACieBrowse'], { quiet: true }) ?? ''); }
    for (const id of CAR) { const m = log.match(new RegExp(`timing ${id}: (\\d+) items in (\\d+) ms`)); if (m && +m[1] > 0) (got[which][`Android Auto, ${id} (ms)`] ??= []).push(+m[2]); }
  }
}
const got = { old: {}, new: {} }; let crashed = false;
for (const [n, which] of ORDER.entries()) {
  adb(['uninstall', 'app.flacie'], { quiet: true }); const put = String(adb(['install', '-r', apks[which]], { timeout: 180000 }) ?? '');
  if (/Failure/.test(put)) { console.log(`FAIL the ${which} build does not install: ${put.trim().slice(0, 200)}`); process.exit(1); }
  const out = path.join(SHOTS, `${which}-${n}.json`), t = Date.now();
  spawnSync('node', [path.join(here, 'run-android.mjs'), '--label', which, '--window', '45', '--scroll-seconds', '20', '--scenarios', SCEN, '--shots', path.join(SHOTS, `${which}-${n}`), '--out', out, ...(ADB ? ['--adb', ADB] : [])], { stdio: ['ignore', 'ignore', 'ignore'], timeout: 780000 });
  const res = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : { scenarios: {} };
  for (const [k, f] of Object.entries(WHAT)) { const v = f(res.scenarios); if (v != null) (got[which][k] ??= []).push(v); }
  await car(which);
  const wrong = Object.entries(res.scenarios).filter(([, s]) => s.error).map(([k, s]) => `${k}: ${s.error}`);
  if (which === 'new' && res.crashBufferAtEnd?.some((l) => /Process: app\.flacie/.test(l))) crashed = true;
  console.log(`${which} (${res.versionName ?? '?'}) took ${Math.round((Date.now() - t) / 1000)} s${wrong.length ? '; ' + wrong.join('; ').slice(0, 300) : ''}`);
}
const mid = (a) => a ? [...a].sort((x, y) => x - y)[a.length >> 1] : '-';
for (const k of [...Object.keys(WHAT), ...CAR.map((id) => `Android Auto, ${id} (ms)`)]) console.log(`::notice title=old and new::${k}: ${mid(got.old[k])} | ${mid(got.new[k])}`);
const none = Object.keys(WHAT).filter((k) => !got.new[k] && ORDER.includes('new') && !(k.startsWith('opens') && !SCEN.includes('cold-start')));
console.log(none.length ? `FAIL no number for the new build: ${none.join(', ')}` : 'PASS every number is there for the new build');
if (crashed) console.log('FAIL the new build crashed');
process.exit(none.length || crashed ? 1 : 0);
