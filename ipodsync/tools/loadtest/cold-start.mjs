// How fast the phone app opens (3y8): cold starts of one or more builds taking turns, against the mock library with 10,000 songs.
//   run-android.ps1 -Apk <apk> -Driver cold-start.mjs [-Extra "--apks before=<a.apk>,after=<b.apk>,before=<a.apk>,after=<b.apk> --starts 8 --modes installed,profile"]
// modes: installed = as the phone has it right after an update (nothing compiled); profile = after Android's own overnight compile of what the profile names.
// --stacks 12: as many more starts with the main thread sampled every 100 ms, kept in <build>-<mode>-stacks.txt (names are the build's: read back with its mapping.txt).
// --trace 3: as many starts with Android's own sampler on (every 1 ms, all threads), kept as <build>-<mode>-<n>.trace; read with cold-trace.mjs.
// --profile 6: what Android itself notes as used in that many starts and a look at every tab, written as rules for baseline-prof.txt (startup.txt: the starts
// alone). Only of a build whose names are kept (-dontobfuscate in proguard-rules.pro, never committed to stay): R8 turns the names round itself later.
// --lived: the app as someone who uses it has it: a queue of 1000 songs left behind (shuffled), 400 favourites, 40 playlists of 100 and a play history of 3000.
// The app's own processor time is counted from outside, so any build can be measured: up to the first frame, and up to 6 s after it (main thread, whole app).
// Prints the middle one of --starts per build and mode: Android's TotalTime, and when each of the app's own marks (Boot.kt) came. All of it: cold-start.json.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn } from './signin-ui.mjs';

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
const START = `am start -W -n ${PKG}/com.ipodemu.ui.MainActivity`, STAT = 'cat /proc/$p/stat /proc/$p/task/$p/stat';
// user + system time of a /proc stat line, in ms (the kernel counts in steps of 10)
const cpu = (l) => { const f = l.slice(l.lastIndexOf(')') + 2).split(' '); return (Number(f[11]) + Number(f[12])) * 10; };
/** A queue, favourites, playlists and a history put in the app's own files, made of the songs it has just saved. */
async function live() {
  adb(['root'], { quiet: true }); await sleep(4000); adb(['wait-for-device'], { quiet: true }); sh(`am force-stop ${PKG}`, { quiet: true });
  const dir = `/data/data/${PKG}/files`, read = (f) => { try { return JSON.parse(sh(`cat ${dir}/${f}`, { quiet: true }) || '{}'); } catch { return {}; } };
  const songs = (read('remote.json').jf ?? []); if (songs.length < 4000) throw new Error(`the saved library has ${songs.length} songs: nothing to live with`);
  const q = songs.slice(0, 1000), order = q.map((_, i) => (i * 7) % 1000), day = 86400000, now = Date.now(), u = read('userdata.json'), at = (i) => songs[(i * 13) % 4000];
  u.fav = Array.from({ length: 400 }, (_, i) => at(i).p); u.favat = Object.fromEntries(u.fav.map((p, i) => [p, now - i * day]));
  u.plays = Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [at(i).p, 1 + i % 9])); u.recent = Array.from({ length: 200 }, (_, i) => at(i).p); u.recentat = Object.fromEntries(u.recent.map((p, i) => [p, now - i * 600000]));
  u.playlog = Array.from({ length: 3000 }, (_, i) => [`${at(i).ti}|${at(i).ar}`.toLowerCase(), 180, 200, now - (3000 - i) * 900000]); u.meta = Object.fromEntries(Array.from({ length: 1500 }, (_, i) => [at(i).p, [at(i).ti, at(i).ar]]));
  u.lists = Array.from({ length: 40 }, (_, k) => ({ id: `lived-${k}`, n: `List ${k + 1}`, p: Array.from({ length: 100 }, (_, i) => songs[(k * 97 + i) % 4000].p), m: now - k * day, jf: '' }));
  for (const [f, o] of [['queue.json', { v: 1, i: 300, pos: 61000, t: q, so: order }], ['userdata.json', u]]) {
    const mine = path.join(SHOTS, f); fs.writeFileSync(mine, JSON.stringify(o)); adb(['push', mine, `/data/local/tmp/${f}`], { quiet: true }); fs.unlinkSync(mine);
    sh(`cp /data/local/tmp/${f} ${dir}/${f} && chown $(stat -c %u:%g ${dir}) ${dir}/${f} && restorecon ${dir}/${f}`, { quiet: true });
  }
  // two starts of their own: Home's shelves are made from this and saved for the next
  for (let i = 0; i < 2; i++) { sh(START, { quiet: true }); await sleep(20000); sh(`am force-stop ${PKG}`, { quiet: true }); }
  console.log(`   lived in: queue.json ${sh(`stat -c %s ${dir}/queue.json`).trim()} bytes, userdata.json ${sh(`stat -c %s ${dir}/userdata.json`).trim()} bytes`);
}
const all = []; let last = '', trace = 0;
try {
  for (const [name, apk] of builds) {
    if (apk && apk !== last) { if (last) adb(['uninstall', PKG], { quiet: true }); const r = adb(['install', '-r', '-d', apk], { timeout: 180000 }); if (!/Success/.test(r)) throw new Error(`install of ${name}: ${r}`); last = apk; }
    await signIn(DEVICE_MOCK); await sleep(20000);   // the library is in and saved
    if (process.argv.includes('--lived')) await live();
    for (const mode of MODES) {
      sh(`cmd package compile --reset ${PKG}`, { quiet: true, timeout: 180000 });
      // the reset throws the app's own profile away too: put back the way the app does it itself in its first minute, then compiled
      if (mode === 'profile') { sh(`am broadcast -a androidx.profileinstaller.action.INSTALL_PROFILE ${PKG}/androidx.profileinstaller.ProfileInstallReceiver`, { quiet: true }); await sleep(3000); sh(`am force-stop ${PKG}`, { quiet: true }); sh(`cmd package compile -m speed-profile -f ${PKG}`, { quiet: true, timeout: 180000 }); }
      const runs = [];
      for (let k = 0; k < STARTS + 1; k++) {
        sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); sh('logcat -c', { quiet: true });
        // one command: the numbers are read on the phone itself, right after the first frame and 6 s later
        const w = sh(`${START}; p=$(pidof ${PKG}); ${STAT}; sleep 6; ${STAT}; for t in /proc/$p/task/*; do cat $t/stat; done`, { quiet: true });
        const st = w.split('\n').filter((l) => /^\d+ \(/.test(l)), c = st.slice(0, 4).map(cpu), by = {};
        for (const l of st.slice(4)) { const n = /\((.*)\)/.exec(l)[1].replace(/[-_ #:]*\d+$/, ''); by[n] = (by[n] ?? 0) + cpu(l); }
        const marks = {}; for (const m of sh('logcat -d -s FLACieBoot', { quiet: true }).matchAll(/(\d+) ms {2}(.+?)\s*$/gm)) marks[m[2].replace(/ took (\d+) ms$/, '')] ??= { at: Number(m[1]), took: Number(/took (\d+) ms/.exec(m[2])?.[1] ?? 0) };
        if (k) runs.push({ total: Number(/TotalTime: (\d+)/.exec(w)?.[1] ?? NaN) || null, marks, cpu: { first: c[0], firstMain: c[1], late: c[2], lateMain: c[3] }, by });   // the first start after an install or a compile is its own story
      }
      all.push({ name, mode, runs });
      console.log(`${name} ${mode}: opens in ${mid(runs.map((r) => r.total))} ms (${runs.map((r) => r.total).join(' ')})`);
      const c = (k) => `${mid(runs.map((r) => r.cpu[k]))} ms`;
      console.log(`   processor: ${c('first')} to the first frame (main thread ${c('firstMain')}), ${c('late')} six seconds later (main thread ${c('lateMain')})`);
      console.log('   by thread: ' + [...new Set(runs.flatMap((r) => Object.keys(r.by)))].map((k) => [k, mid(runs.map((r) => r.by[k] ?? 0))]).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${v}`).join(', '));
      const keys = [...new Set(runs.flatMap((r) => Object.keys(r.marks)))].map((k) => [k, mid(runs.map((r) => r.marks[k]?.at)), mid(runs.map((r) => r.marks[k]?.took))]).sort((a, b) => a[1] - b[1]);
      for (const [k, at, took] of keys) console.log(`   ${String(at).padStart(5)} ms  ${k}${took ? ` (${took} ms)` : ''}`);
      console.log('   compiled: ' + [...new Set(sh(`dumpsys package ${PKG}`, { quiet: true }).match(/\[status=[^\]]+\][^\n]*/g) ?? ['?'])].join(' | ').slice(0, 300));
      let st = ''; for (let k = 0; k < Number(arg('stacks', 0)); k++) {
        sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); sh('logcat -c', { quiet: true });
        sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity --ez bootstacks true`, { quiet: true }); await sleep(3000); st += sh('logcat -d -s FLACieStack FLACieBoot', { quiet: true });
      }
      for (let k = 0; k < Number(arg('trace', 0)); k++) {
        sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); const f = '/data/local/tmp/cold.trace'; sh(`rm -f ${f}`, { quiet: true });
        sh(`am start -W --start-profiler ${f} --sampling 1000 -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(5000);
        sh(`am profile stop ${PKG}`, { quiet: true }); await sleep(4000); const to = path.join(SHOTS, `${name}-${mode}-${++trace}.trace`);
        adb(['pull', f, to], { quiet: true }); console.log(`   trace ${path.basename(to)}: ${fs.existsSync(to) ? fs.statSync(to).size : 'none'}`);
      }
      if (st) fs.writeFileSync(path.join(SHOTS, `${name}-${mode}-stacks.txt`), st);
      fs.writeFileSync(path.join(SHOTS, 'cold-start.json'), JSON.stringify(all, null, 1));
    }
  }
  if (Number(arg('profile', 0))) {
    adb(['root'], { quiet: true }); await sleep(4000); adb(['wait-for-device'], { quiet: true });
    sh(`cmd package compile --reset ${PKG}`, { quiet: true, timeout: 180000 });
    const keep = async (file) => {
      sh(`kill -s SIGUSR1 $(pidof ${PKG})`, { quiet: true }); await sleep(3000);   // the profile saved now
      sh(`pm dump-profiles --dump-classes-and-methods ${PKG}`, { quiet: true, timeout: 180000 });
      const from = sh('ls /data/misc/profman/*.txt', { quiet: true }).split(/\s+/).find((x) => x.includes(PKG)); if (!from) throw new Error('no profile was written');
      adb(['pull', from, path.join(SHOTS, file)], { quiet: true }); console.log(`   ${file}: ${fs.readFileSync(path.join(SHOTS, file), 'utf8').split('\n').length} rules`);
    };
    for (let k = 0; k < Number(arg('profile', 0)); k++) { sh(`am force-stop ${PKG}`, { quiet: true }); await sleep(1500); sh(START, { quiet: true }); await sleep(9000); sh(`kill -s SIGUSR1 $(pidof ${PKG})`, { quiet: true }); await sleep(2500); }
    await keep('startup.txt');
    const [w, h] = /(\d+)x(\d+)/.exec(sh('wm size')).slice(1).map(Number);
    for (const x of [0.3, 0.5, 0.7, 0.9, 0.1]) {
      sh(`input tap ${Math.round(w * x)} ${Math.round(h * 0.955)}`); await sleep(3000);
      for (let i = 0; i < 4; i++) { sh(`input swipe ${w / 2} ${Math.round(h * 0.75)} ${w / 2} ${Math.round(h * 0.3)} 250`); await sleep(900); }
      for (let i = 0; i < 2; i++) { sh(`input swipe ${w / 2} ${Math.round(h * 0.35)} ${w / 2} ${Math.round(h * 0.8)} 250`); await sleep(900); }
    }
    await keep('profile.txt');
  }
  process.exit(0);
} catch (e) { console.log('FAILED: ' + e.message); process.exit(1); }
