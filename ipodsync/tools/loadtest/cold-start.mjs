// How fast the phone app opens (3y8): cold starts of one or more builds taking turns, against the mock library with 10,000 songs.
//   run-android.ps1 -Apk <apk> -Driver cold-start.mjs [-Extra "--apks before=<a.apk>,after=<b.apk>,before=<a.apk>,after=<b.apk> --starts 8 --modes installed,profile"]
// modes: installed = as the phone has it right after an update (nothing compiled); profile = after Android's own overnight compile of what the profile names.
// --stacks 12: as many more starts with the main thread sampled every 100 ms, kept in <build>-<mode>-stacks.txt (names are the build's: read back with its mapping.txt).
// --queue: a long list is played and paused first, so every start has a queue to bring back (4i2). --warm 5: as many times back to the app after the Home key.
// --feel: then also opening the pages, late frames while scrolling, a tap to its sound, and memory (feel.mjs), a line per number. --settle 20: seconds for the first sync.
// With builds named before and after: each number of --feel also beside its limit (1q4, beside() in feel.mjs), and the walk fails over one.
// Prints the middle one of --starts per build and mode: Android's TotalTime, and when each of the app's own marks (Boot.kt) came. All of it: cold-start.json.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, find, label, tapNode, tapAt, openSongs, key, waitUi, mediaSession, onScreen } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { beside, feel, line, numbers } from './feel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8497)), SHOTS = arg('shots', '.'), STARTS = Number(arg('starts', 8)), MODES = arg('modes', 'installed,profile').split(',');
setAdb(arg('adb', ''));
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', arg('items', '10000')], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); requireEmulator(); await requireMock(MOCK);

const mid = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const builds = arg('apks', '') ? arg('apks', '').split(',').map((x) => { const i = x.indexOf('='); return [x.slice(0, i), x.slice(i + 1)]; }) : [['run', '']];
const QUEUE = process.argv.includes('--queue'), WARM = Number(arg('warm', 0));
const spread = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? `${mid(s)} ms, ${s[0]} to ${s[s.length - 1]}, ${s.length} times` : 'not measured'; };
/** Library > Songs, a tap on a song (it plays the list from there), then paused: the queue is saved on the pause. */
let unpressed = 0;
async function leaveQueue() {
  const tab = await waitUi((n) => !!find(n, /^Library$/), 30000); if (!tab) throw new Error('no Library tab; ' + onScreen());
  tapNode(find(tab, /^Library$/)); await sleep(2500);
  if (!await openSongs()) throw new Error('no Songs button in the Library; ' + onScreen());
  const row = (n) => n.find((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1900), ui = await waitUi((n) => !!row(n), 60000);
  if (!ui) throw new Error('no song in the list; ' + onScreen());
  // (pressed once the row stands where it stood a moment before: rows still coming in move under the finger)
  let on = row(ui); for (let i = 0; i < 10; i++) { await sleep(800); const now = row(dump() ?? []); const still = now && label(now) === label(on) && now.cy === on.cy; on = now ?? on; if (still) break; }
  console.log(`queue: pressing ${label(on)} at ${on.cy}; the list reads ${(dump() ?? []).filter((x) => x.text && x.cy > 300 && x.cy <= on.cy).map((x) => `${x.text}@${x.cy}`).slice(-8).join(' | ')}`);
  tapAt(500, on.cy);
  let m = null; for (let i = 0; i < 60 && m?.state !== 3; i++) { await sleep(500); m = mediaSession(); }
  if (m?.state !== 3) throw new Error('the song never played: ' + JSON.stringify(m));
  await sleep(4000); key('KEYCODE_MEDIA_PAUSE'); await sleep(4000);
  // what is left behind is what has to come back, whatever its name; and it is the song that was pressed
  const left = mediaSession().description ?? '';
  console.log(`queue: left paused on ${left || 'no song'}`);
  if (!left.startsWith(`${label(on)},`)) { unpressed++; console.log(`FAIL queue: ${label(on)} was pressed and ${left || 'nothing'} plays`); }
  return left;
}
const FEEL = process.argv.includes('--feel'); let unfelt = 0;
if (FEEL) await fetch(`${MOCK}/__theirs?public=1&name=Long&n=1500`);
const all = []; let last = '';
try {
  for (const [name, apk] of builds) {
    if (apk && apk !== last) {
      // a release and a build made here are signed with different keys: the one cannot replace the other
      if (builds.length > 1) adb(['uninstall', PKG], { quiet: true });
      const r = adb(['install', '-r', '-d', apk], { timeout: 180000 }); if (!/Success/.test(r)) throw new Error(`install of ${name}: ${r}`); last = apk;
    }
    await signIn(DEVICE_MOCK); if (FEEL) await welcomeAway(); await sleep(Number(arg('settle', 20)) * 1000);   // the library is in and saved
    const left = QUEUE ? await leaveQueue() : '';
    for (const mode of MODES) {
      sh(`cmd package compile --reset ${PKG}`, { quiet: true, timeout: 180000 });
      // the reset throws the app's own profile away too: put back the way the app does it itself in its first minute, then compiled
      if (mode === 'profile') { sh(`am broadcast -a androidx.profileinstaller.action.INSTALL_PROFILE ${PKG}/androidx.profileinstaller.ProfileInstallReceiver`, { quiet: true }); await sleep(3000); sh(`am force-stop ${PKG}`, { quiet: true }); sh(`cmd package compile -m speed-profile -f ${PKG}`, { quiet: true, timeout: 180000 }); }
      const runs = []; let queued = 0;
      for (let k = 0; k < STARTS + 1; k++) {
        sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); sh('logcat -c', { quiet: true });
        const w = sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(4000);
        const marks = {}; for (const m of sh('logcat -d -s FLACieBoot', { quiet: true }).matchAll(/(\d+) ms {2}(.+?)\s*$/gm)) marks[m[2].replace(/ took (\d+) ms$/, '')] ??= { at: Number(m[1]), took: Number(/took (\d+) ms/.exec(m[2])?.[1] ?? 0) };
        // (the media session starts after the first frame and loads the library first, 4i2: looked at once after 4 s it was not there yet on a slow emulator, with either build, 1 Jan.
        // What was measured is read already; how long it took is said)
        if (QUEUE && k) { const t = Date.now(); let d = ''; while ((d = mediaSession().description ?? '') !== left && Date.now() - t < 20000) await sleep(700); if (left && d === left) queued++; console.log(`start ${k}: the queue ${left && d === left ? 'was there' : `was not there (${d || 'no session'})`} ${4 + Math.round((Date.now() - t) / 1000)} s after the start`); }
        if (k) runs.push({ total: Number(/TotalTime: (\d+)/.exec(w)?.[1] ?? NaN) || null, marks });   // the first start after an install or a compile is its own story
      }
      const warm = []; for (let k = 0; k < WARM; k++) {
        key('KEYCODE_HOME'); await sleep(2000);
        warm.push(Number(/TotalTime: (\d+)/.exec(sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }))?.[1] ?? NaN) || null); await sleep(1500);
      }
      all.push({ name, mode, runs, warm, queued });
      if (QUEUE) console.log(`${name} ${mode}: ${queued === runs.length ? 'PASS' : 'FAIL'} the queue came back in ${queued} of ${runs.length} starts`);
      if (WARM) console.log(`${name} ${mode}: back again in ${spread(warm)}`);
      console.log(`${name} ${mode}: opens in ${mid(runs.map((r) => r.total))} ms (${runs.map((r) => r.total).join(' ')})`);
      if (FEEL) {
        const at = (re) => runs.map((r) => Object.entries(r.marks).find(([k]) => re.test(k))?.[1].at);
        console.log(line(`${name} ${mode}`, 'cold start', runs.map((r) => r.total), 'ms')); console.log(line(`${name} ${mode}`, "cold start to Home's rows", at(/^home: shelves drawn/), 'ms'));
        unfelt += await feel(PKG, `${name} ${mode}`, { opens: Number(arg('opens', 3)), taps: Number(arg('taps', 3)), only: arg('page', ''), shots: SHOTS });
      }
      const keys = [...new Set(runs.flatMap((r) => Object.keys(r.marks)))].map((k) => [k, mid(runs.map((r) => r.marks[k]?.at)), mid(runs.map((r) => r.marks[k]?.took))]).sort((a, b) => a[1] - b[1]);
      for (const [k, at, took] of keys) console.log(`   ${String(at).padStart(5)} ms  ${k}${took ? ` (${took} ms)` : ''}`);
      console.log('   compiled: ' + [...new Set(sh(`dumpsys package ${PKG}`, { quiet: true }).match(/\[status=[^\]]+\][^\n]*/g) ?? ['?'])].join(' | ').slice(0, 300));
      let st = ''; for (let k = 0; k < Number(arg('stacks', 0)); k++) {
        sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); sh('logcat -c', { quiet: true });
        sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity --ez bootstacks true`, { quiet: true }); await sleep(3000); st += sh('logcat -d -s FLACieStack FLACieBoot', { quiet: true });
      }
      if (st) fs.writeFileSync(path.join(SHOTS, `${name}-${mode}-stacks.txt`), st);
      fs.writeFileSync(path.join(SHOTS, 'cold-start.json'), JSON.stringify(all, null, 1));
    }
  }
  // the same build's turns together: what a change is worth, beside how far one build's own starts lie apart
  if (builds.length > 1) for (const mode of MODES) for (const name of [...new Set(all.map((x) => x.name))]) {
    const of = all.filter((x) => x.name === name && x.mode === mode), rs = of.flatMap((x) => x.runs), at = (re) => rs.map((r) => Object.entries(r.marks).find(([k]) => re.test(k))?.[1].at);
    console.log(`TOGETHER ${name} ${mode}: opens ${spread(rs.map((r) => r.total))} | first frame ${spread(at(/^frame 1 drawn/))} | Home's rows ${spread(at(/^home: shelves drawn/))} | library ${spread(at(/^library loaded/))}${WARM ? ` | back again ${spread(of.flatMap((x) => x.warm))}` : ''}`);
  }
  let over = 0; if (FEEL) for (const mode of MODES) {
    const b = numbers.get(`before ${mode}`), a = numbers.get(`after ${mode}`); if (!a || !b) continue;
    for (const r of beside(b, a)) { if (r.over) over++; console.log(`${r.over ? 'FAIL' : 'NUMBER'} limit | ${r.what} | ${r.before} ${r.unit} | ${r.after} ${r.unit} | ${r.most == null ? 'no limit' : 'at most ' + r.most}`); }
  }
  process.exit(over || unfelt || unpressed || all.some((x) => QUEUE && x.queued < x.runs.length) ? 1 : 0);
} catch (e) { console.log('FAILED: ' + e.message); process.exit(1); }
