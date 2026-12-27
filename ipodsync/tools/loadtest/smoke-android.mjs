// Emulator smoke test of one FLACie APK against the 10,000-song mock Jellyfin (fast profile). Started by run-android.ps1 -Driver smoke-android.mjs
// (which boots the emulator and installs the APK); standalone with an emulator up:
//   node smoke-android.mjs --port 8296 [--out smoke.json] [--shots <dir>] [--adb <adb.exe>]
// Steps: sign in with Quick Connect, library loads, scroll, play, 40-skip burst, pause + force-stop + relaunch (queue and position come back),
// Settings > Storage (cache line, Clear cache, library stays), Up next (Play next / Move up / Move down / Remove with the song playing now staying current),
// crash buffer and ANR check. Every check lands in the JSON as { name, pass, detail }.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, sh, sleep, setAdb, anrCount, dump, has, find, label, tapNode, tapAt, drag, typeText, key, shot, waitUi, mediaSession, noSong } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), ITEMS = Number(arg('items', 10000));
const OUT = arg('out', path.join(here, 'smoke-android.json'));
const SHOTS = arg('shots', 'C:\\wt\\android-shots\\smoke');
setAdb(arg('adb', ''));
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const stats = async () => (await fetch(`${MOCK}/__stats`)).json();
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass, detail: String(detail) }); console.error(`[smoke] ${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
const S = (n) => path.join(SHOTS, n + '.png');
// --only core,skips,relaunch,storage,upnext (owner, 20 Dec, 3g2: "…"): a beta whose change touches only some parts of the app runs only
// those groups. Sign-in, library, play, the cost check and the crash/ANR checks always run; no --only (or --only all) runs every check.
const GROUPS = ['skips', 'relaunch', 'storage', 'upnext'];
const ONLY = String(arg('only', process.env.SMOKE_ONLY || 'all')).split(',').map((g) => g.trim()).filter(Boolean);
const runs = (g) => ONLY.includes('all') || ONLY.includes(g);

let mock = null;
async function startMock() {
  mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', String(ITEMS), '--streamms', '1500'], { stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
  await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
}
const stopMock = () => { if (mock) { try { mock.kill('SIGKILL'); } catch { } mock = null; } };
process.on('exit', stopMock);

const launch = () => sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
const songsCount = (nodes) => { if (!nodes) return -1; for (const n of nodes) { const m = /^([\d,]+) songs?\b/i.exec(label(n).trim()); if (m) return Number(m[1].replace(/,/g, '')); } return -1; };
const titleOf = (d) => (d ?? '').split(',')[0].trim();
// design I: the song list is Library's Songs (there is no Explore tab), and Settings is the gear at the top of Home
// since 29 Nov an empty Search has no Songs chip: Library's Songs tile
// (since 21 Dec, 3m4, the Library's Radio and Together come before Browse, so its Songs tile can be below the screen: scroll to it)
const openSongs = async () => {
  if (!tapNav('Library')) return false; await sleep(1500);
  let ui = dump(), chip = ui && find(ui, /^Songs$/);
  for (let i = 0; i < 6 && !chip; i++) { sh('cmd input swipe 500 1600 500 900 300'); await sleep(700); ui = dump(); chip = ui && find(ui, /^Songs$/); }
  if (chip) { tapNode(chip); await sleep(1500); }
  return true;
};
// Settings is a tab since 28 Nov (no gear on Home): the tab first, the old gear only if there is no tab
const openSettings = async () => { if (tapNav('Settings')) return; tapNav('Home'); await sleep(1500); const ui = dump(); const g = ui && (ui.find((q) => q.desc === 'Settings') ?? find(ui, 'Settings')); if (g) tapNode(g); };
// … since 28 Nov: matched without case
const tapNav = (name) => { const ui = dump(); const n = ui && ui.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const azIndex = new Map(Array.from({ length: ITEMS }, (_, i) => 'Song ' + (i + 1)).sort().map((t, i) => [t, i]));
const pos = (d) => azIndex.get(titleOf(d)) ?? null;

// item 36, the phone's timing tool: how long a song takes to start and a skip to land, read from the media session (each read is one adb
// dumpsys, a few hundred ms on the old PC, so these are coarse: good for spotting a slowdown between builds, not for fine tuning). Written
// into the result file and docs/audit/speed-phone.md; never a pass/fail check.
const timings = { start: [], skip: [] };
let resources = null;
async function playFirstVisible() {
  let t0 = null;
  for (let i = 0; i < 5; i++) {
    const ui = dump();
    const row = ui && ui.filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 2000)[0];
    if (row) { t0 = Date.now(); tapAt(500, row.cy); break; }
    await sleep(1500);
  }
  for (let i = 0; i < 120; i++) { const m = mediaSession(); if (m.state === 3) { if (t0) timings.start.push(Date.now() - t0); return m; } await sleep(100); }
  return mediaSession();
}
// one Next, timed until the next song's name is in the session and it plays
async function timeOneSkip() {
  const was = mediaSession().description, t0 = Date.now();
  key('KEYCODE_MEDIA_NEXT');
  for (let i = 0; i < 120; i++) { const m = mediaSession(); if (m.state === 3 && m.description && m.description !== was) { timings.skip.push(Date.now() - t0); return; } await sleep(100); }
}

// the mini player's song name is in the bottom fifth of the 2400 px screen, above the tab bar (it sat at 1930 on 5 Dec, under a 1950 line before);
// the lowest "Song N" there is the mini player's, not a list row behind it
const MINI_Y = 1850;

async function main() {
  await startMock();
  const ver = /versionName=(\S+)/.exec(sh(`dumpsys package ${PKG}`, { quiet: true }))?.[1];
  check('installed build', !!ver, ver);
  // the app stays light (1q4, 25 Dec): 54.0 MB in b149.82, 41.9 MB in b149.113. The limit goes up only on purpose, with the reason here
  const apk = /package:(\S+base\.apk)/.exec(sh(`pm path ${PKG}`, { quiet: true }))?.[1], mb = Number(apk && sh(`stat -c %s ${apk}`, { quiet: true }).trim()) / 1e6;
  check('the app is at most 46 MB', mb > 1 && mb <= 46, `${Number.isFinite(mb) ? mb.toFixed(1) : '?'} MB`);
  await requireMock(MOCK); sh('logcat -c', { quiet: true });

  // 1. sign in (signin-ui.mjs: the address is read back, and a half typed one never goes on)
  let ui, why = '';
  try { await signIn(DEVICE_MOCK); } catch (e) { why = String(e.message); fs.mkdirSync(SHOTS, { recursive: true }); fs.writeFileSync(path.join(SHOTS, 'no-login-logcat.txt'), sh('logcat -d', { quiet: true }) || ''); }
  check('first-launch screen shows Sign in with Jellyfin', !/sign-in screen never came/.test(why));
  check('Quick Connect sign-in completes', !why, why);
  if (why) throw new Error(`not signed in: ${why} (the phone's log: no-login-logcat.txt, beside the pictures)`);
  shot(S('01-after-signin'));

  // 2. library loads
  let n = -1; const t0 = Date.now();
  for (let i = 0; i < 80 && n < ITEMS; i++) {
    ui = dump();
    if (songsCount(ui) < 0 && ui) await openSongs();
    n = Math.max(n, songsCount(ui));
    if (n >= ITEMS) break;
    await sleep(2000);
  }
  check(`library loads (${ITEMS} songs listed)`, n >= ITEMS, `${n} songs after ${Math.round((Date.now() - t0) / 1000)} s`);
  shot(S('02-songs'));

  // 3. scroll
  const firstBefore = (dump() ?? []).filter((x) => /^Song \d+$/.test(label(x))).map(label)[0];
  // (24 Dec: these were swipes of 100 ms. On a slow emulator such a swipe is over before it sent one move, so the app gets a press and a let-go: a
  // tap. A song then played already, and the walk's own tap on that row paused it. drag sends its moves one by one, however slow the machine is.)
  for (let i = 0; i < 8; i++) drag(500, 1800, 500, 600, 5);
  await sleep(1500);
  const firstAfter = (dump() ?? []).filter((x) => /^Song \d+$/.test(label(x))).map(label)[0];
  check('scrolling moves the list', firstBefore && firstAfter && firstBefore !== firstAfter, `${firstBefore} -> ${firstAfter}`);
  shot(S('03-scrolled'));
  const stScroll = await stats();

  // 4. play
  const early = mediaSession();
  check('scrolling starts no song', early.state !== 3 && !/^Song \d+/.test(titleOf(early.description) ?? ''), `state ${early.state}, ${titleOf(early.description)}`);
  const m = await playFirstVisible();
  // (24 Dec: once it stood paused a second in and nothing told why: who took the sound, which player events came, which keys were sent)
  if (m.state !== 3) {
    const q = { quiet: true, timeout: 40000 }, part = (name, cmd) => `== ${name}\n${sh(cmd, q) || ''}\n`;
    fs.writeFileSync(path.join(SHOTS, 'why-paused.txt'), part('session', "dumpsys media_session | grep -A28 'package=app.flacie' | head -60") + part('audio', "dumpsys audio | grep -iE 'focus|noisy|piid|event:|muted' | tail -60")
      + part('broadcasts', "dumpsys activity broadcasts history | grep -E 'act=' | grep -iE 'noisy|headset|a2dp|audio' | head -20") + part('app', `logcat -d --pid=$(pidof ${PKG}) | grep -v FLACieGate | tail -250`));
  }
  check('a song plays (media session PLAYING)', m.state === 3, `${titleOf(m.description)}, state ${m.state} at ${m.position} ms${m.state === 3 ? '' : ` (why-paused.txt); ${noSong()}`}`);
  shot(S('04-playing'));

  if (runs('skips')) {
  // timings: three single skips, each after the song has settled
  for (let i = 0; i < 3; i++) { await sleep(1500); await timeOneSkip(); }
  // the same on a weak signal (owner, 3 Dec, in the car: "…"): the emulator's line slowed to EDGE with GPRS's delay, two skips
  // timed; each must play within 20 s (a song that can't start gives way or is fetched fresh well before then). The line is put back after.
  timings.weakSkip = [];
  try {
    adb(['emu', 'network', 'speed', 'edge'], { quiet: true }); adb(['emu', 'network', 'delay', 'gprs'], { quiet: true });
    for (let i = 0; i < 2; i++) {
      await sleep(1500);
      const was = mediaSession().description, t0 = Date.now(); key('KEYCODE_MEDIA_NEXT');
      let ms = -1; for (let k = 0; k < 300; k++) { const m = mediaSession(); if (m.state === 3 && m.description && m.description !== was) { ms = Date.now() - t0; break; } await sleep(100); }
      timings.weakSkip.push(ms);
    }
  } finally { adb(['emu', 'network', 'speed', 'full'], { quiet: true }); adb(['emu', 'network', 'delay', 'none'], { quiet: true }); }
  check('on a weak (EDGE) signal a skipped-to song plays within 20 s', timings.weakSkip.length > 0 && timings.weakSkip.every((ms) => ms >= 0 && ms <= 20000), timings.weakSkip.join(', ') + ' ms');

  // 5. 40-skip burst (app in front, as a user pressing Next in the app would; keys one after the other)
  await sleep(1000);
  const before = mediaSession(); await fetch(`${MOCK}/__reset`);
  const tb = Date.now();
  sh(`i=0; while [ $i -lt 40 ]; do cmd input keyevent 87; sleep 0.01; i=$((i+1)); done`, { timeout: 180000 });
  const target = pos(before.description) === null ? null : pos(before.description) + 40;
  let ready = null, mm = null;
  for (let i = 0; i < 120 && ready === null; i++) { mm = mediaSession(); if (mm.state === 3 && target !== null && pos(mm.description) !== null && pos(mm.description) >= target) ready = Date.now() - tb; else await sleep(250); }
  const sb = await stats();
  check('40-skip burst ends playing the song 40 places on', ready !== null, `${titleOf(before.description)} -> ${titleOf(mm?.description)}, ready ${ready} ms, ${sb.total} requests, streams ${sb.streamsOpened} opened / ${sb.streamsAborted} aborted`);
  shot(S('05-after-burst'));
  }

  if (runs('relaunch')) {
  // 6. pause, kill, relaunch
  key('KEYCODE_MEDIA_PAUSE'); await sleep(2500);
  const paused = mediaSession();
  check('pause works', paused.state === 2, `state ${paused.state}`);
  await sleep(4000);   // the queue is written to disk a moment after changes
  sh(`am force-stop ${PKG}`); await sleep(2500);
  // a cold start, timed by Android itself (am start -W: until the first frame is drawn); the owner, 3 Dec: "…" (a number to compare
  // builds by, not a pass/fail check)
  const cold = String(sh(`am start -W -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true, timeout: 60000 }) ?? '');
  const coldMs = Number(/TotalTime:\s*(\d+)/.exec(cold)?.[1] ?? -1);
  if (coldMs > 0) timings.coldStart = [coldMs];
  await sleep(6000);
  ui = await waitUi((x) => x.some((q) => /^Song \d+$/.test(label(q)) && q.cy > MINI_Y) || has(x, titleOf(paused.description)), 60000, 2000);
  const mini = ui && find(ui, titleOf(paused.description), { minY: MINI_Y });
  shot(S('06-relaunched'));
  check('relaunch restores the queue (mini player names the paused song)', !!mini, `paused on ${titleOf(paused.description)} at ${paused.position} ms`);
  const mini2 = ui && ui.filter((q) => /^Song \d+$/.test(label(q)) && q.cy > 1700).map(label);
  check('relaunch is not auto-playing', mediaSession().state !== 3, `state ${mediaSession().state}`);
  }

  if (runs('storage')) {
  // 7. Settings > Storage
  await openSettings(); await sleep(2000);
  // Settings keeps its place in the page, so it can open below Storage (new PC, 1 Dec: the search only scrolled down and never found it): to the top first
  // to the end of the page, not a set number of swipes: how far one goes differs between runs, and 25 once stopped in Appearance, short of Storage, on a page
  // unchanged since the run before had found it (24 Dec). The page stands at
  // its end (or at its top) once two drags in a row changed nothing on the screen
  const seen = (ui) => (ui ?? []).map((q) => `${label(q)}@${q.cy}`).join('|');
  for (let i = 0, was = null, still = 0; i < 40 && still < 2; i++) { drag(500, 700, 500, 1900, 5); await sleep(250); const now = seen(dump()); still = now && now === was ? still + 1 : 0; was = now; }
  await sleep(600);
  let cacheLine = null;
  for (let i = 0, was = null, still = 0; i < 80 && still < 2 && !cacheLine; i++) {
    ui = dump();
    const c = ui && find(ui, /^Cache/);
    if (c) { cacheLine = ui; break; }
    const now = seen(ui); still = now && now === was ? still + 1 : 0; was = now;
    // a slow drag, not a fling: on the GPU emulator a 200 ms swipe flung the list straight past the Storage panel (new PC, 1 Dec)
    sh('cmd input swipe 500 1600 500 1000 700'); await sleep(700);
  }
  const rowText = (ui, head) => { const i = ui.findIndex((q) => label(q).startsWith(head)); return i < 0 ? null : ui.slice(i, i + 4).map(label).join(' | '); };
  shot(S('07-settings-storage'));
  check('Settings > Storage shows a cache size', !!cacheLine && /\d/.test(rowText(cacheLine, 'Cache') ?? ''), rowText(cacheLine ?? [], 'Cache') ?? 'no Cache row');
  if (cacheLine) {
    let clr = find(cacheLine, 'Clear cache');
    for (let i = 0; i < 5 && !clr; i++) { sh('cmd input swipe 500 1700 500 1300 200'); await sleep(900); cacheLine = dump() ?? cacheLine; clr = find(cacheLine, 'Clear cache'); }
    if (!clr) throw new Error('Clear cache row not found');
    tapNode(clr); await sleep(5000);
    const after = dump();
    shot(S('08-cache-cleared'));
    check('Clear cache runs', !!after && !has(after, 'Clearing'), rowText(after ?? [], 'Cache') ?? '');
    await openSongs(); await sleep(2500);
    const u2 = await waitUi((x) => songsCount(x) > 0, 30000, 1500);
    check('library stays after Clear cache', songsCount(u2) >= ITEMS, `${songsCount(u2)} songs`);
    shot(S('09-library-after-clear'));
  }
  }

  if (runs('upnext')) {
  // 8. Up next (from the song list, which Storage leaves open; opened here when Storage was skipped)
  if (!runs('storage')) { await openSongs(); await sleep(2500); }
  ui = dump();
  const play2 = await playFirstVisible();
  key('KEYCODE_MEDIA_PAUSE'); await sleep(1500);
  const cur = mediaSession();
  // open Now Playing (tap the mini player), then the queue pane
  ui = dump();
  const miniNode = ui && ui.filter((q) => /^Song \d+$/.test(label(q)) && q.cy > MINI_Y && q.cy < 2150).sort((a, b) => b.cy - a.cy)[0];
  if (miniNode) { tapAt(400, miniNode.cy); await sleep(2500); }
  shot(S('10-now-playing'));
  ui = dump();
  // a quick drag along the top of the tick ring seeks, and doesn't scroll the page (owner, 2 Dec: "…";
  // the ring used to wait 150 ms and hand an early move to the page). Paused, so the position only moves by the seek.
  const ring = ui && ui.find((q) => q.desc === 'Seek');
  if (ring) {
    const before = mediaSession().position;
    const y = ring.y1 + 12;
    // the right half of the top edge only: the ring's start and end meet at 12 o'clock, and a drag across that seam lands at either end
    sh(`input swipe ${Math.round(ring.x1 + ring.w * 0.55)} ${y} ${Math.round(ring.x1 + ring.w * 0.9)} ${y} 100`); await sleep(1500);
    const after = mediaSession().position;
    const ring2 = (dump() ?? []).find((q) => q.desc === 'Seek');
    check('a quick drag along the ring seeks and the page stays put', Math.abs(after - before) > 1000 && ring2 && Math.abs(ring2.y1 - ring.y1) < 4,
      `position ${before} -> ${after} ms, ring top ${ring.y1} -> ${ring2?.y1}`);
    ui = dump();
  } else check('a quick drag along the ring seeks and the page stays put', false, 'no Seek ring on Now Playing');
  // no Up next button in the row since 26 Nov (owner): More lists it (the Up next line under the controls and swiping go there too)
  // icons only since 28 Nov: the button is named "More options" (its word is gone)
  const moreBtn = ui && ui.filter((q) => /^More( options)?$/.test(label(q))).sort((a, b) => b.cy - a.cy)[0];
  if (moreBtn) { tapNode(moreBtn); await sleep(1500); ui = dump(); }
  { const o = ui && find(ui, /^Player options/); if (o) { tapNode(o); await sleep(1500); ui = dump(); } }   // (the player's own rows are a step further in, 4n6)
  const upBtn = ui && find(ui, /^Up next$/i);
  if (upBtn) { tapNode(upBtn); await sleep(2000); }
  shot(S('11-up-next'));
  ui = dump();
  const more = ui ? ui.filter((q) => /^More for Song \d+/.test(q.desc)) : [];
  check('Up next lists songs with a More button', more.length >= 2, `${more.length} rows with More`);
  if (more.length >= 2) {
    const names = (u) => u.filter((q) => /^More for Song \d+/.test(q.desc)).sort((a, b) => a.cy - b.cy).map((q) => q.desc.replace('More for ', ''));
    const list0 = names(ui);
    const target1 = more[2];   // the second upcoming row (more[0] is the playing song, more[1] the next one: no Move up / Play next there)
    tapNode(target1); await sleep(1500);
    shot(S('12-up-next-sheet'));
    let sheet = dump();
    const items0 = (sheet ?? []).map(label).filter((s) => /Play next|Move up|Move down|Remove from (the )?queue/.test(s));
    check('row sheet offers Play next / Move up / Move down / Remove', items0.length >= 3, items0.join(', '));
    const mv = sheet && find(sheet, 'Move down');
    if (mv) { tapNode(mv); await sleep(1500); }
    ui = dump(); const list1 = ui ? names(ui) : [];
    check('Move down changes the order', list1.join() !== list0.join(), `${list0.slice(0, 5).join(', ')} -> ${list1.slice(0, 5).join(', ')}`);
    check('the playing song stays current after Move down', titleOf(mediaSession().description) === titleOf(cur.description), `${titleOf(cur.description)} now ${titleOf(mediaSession().description)}`);
    // Move up the same song again
    const more2 = ui ? ui.filter((q) => /^More for Song \d+/.test(q.desc)) : [];
    if (more2.length >= 4) {
      tapNode(more2[3]); await sleep(1500);
      sheet = dump(); const up = sheet && find(sheet, 'Move up');
      if (up) { tapNode(up); await sleep(1500); }
      ui = dump(); const list2 = ui ? names(ui) : [];
      check('Move up changes the order', list2.join() !== list1.join(), `${list1.slice(0, 5).join(', ')} -> ${list2.slice(0, 5).join(', ')}`);
    }
    // Remove one
    const more3 = ui ? ui.filter((q) => /^More for Song \d+/.test(q.desc)) : [];
    if (more3.length >= 3) {
      const victim = /Song \d+/.exec(more3[2].desc)[0];
      tapNode(more3[2]); await sleep(1500);
      sheet = dump(); const rm = sheet && find(sheet, 'Remove from the queue');
      if (rm) { tapNode(rm); await sleep(1500); }
      ui = dump(); const list3 = ui ? names(ui) : [];
      check('Remove takes the song out of Up next', !list3.includes(victim), `removed ${victim}`);
      check('the playing song stays current after Remove', titleOf(mediaSession().description) === titleOf(cur.description), `${titleOf(mediaSession().description)}`);
    }
    shot(S('13-up-next-end'));
  }
  }

  // 8b. what the app costs (owner, 3 Dec: "…"): memory, CPU while a song plays with Now Playing open, and the
  // share of slow frames (GPU) over the run; written to docs/audit/resources-phone.md. Limits are generous, to catch a leak or a busy loop, not to tune.
  try {
    const mem = sh(`dumpsys meminfo ${PKG}`, { quiet: true });
    const pssKb = Number(/TOTAL PSS:\s+(\d+)/.exec(mem)?.[1] ?? /TOTAL\s+(\d+)/.exec(mem)?.[1] ?? 0);
    key('KEYCODE_MEDIA_PLAY'); await sleep(2000);
    const cpu = [];
    for (let i = 0; i < 5; i++) { const t = sh(`top -b -n 1 -o %CPU,ARGS`, { quiet: true }).split('\n').find((l) => l.includes(PKG) && !l.includes(':')); if (t) cpu.push(Number(t.trim().split(/\s+/)[0]) || 0); await sleep(1000); }
    // which threads spend it (9 Dec: Now Playing read 100 % in some samples): the busiest four, over a one-second window, three times
    const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(/\s+/)[0];
    const threads = [];
    for (let i = 0; pid && i < 3; i++) {
      const rows = sh(`top -H -b -n 2 -d 1 -p ${pid} -o %CPU,TID,CMD`, { quiet: true }).split('\n').map((l) => l.trim()).filter((l) => /^[\d.]+\s+\d+\s+\S/.test(l));
      threads.push(rows.slice(Math.floor(rows.length / 2)).sort((x, y) => Number(y.split(/\s+/)[0]) - Number(x.split(/\s+/)[0])).slice(0, 4).join(' | '));
    }
    const gfx = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true });
    const frames = Number(/Total frames rendered: (\d+)/.exec(gfx)?.[1] ?? 0), janky = /Janky frames: (\d+) \(([\d.]+)%\)/.exec(gfx);
    resources = { pssMb: Math.round(pssKb / 1024), cpuWhilePlaying: cpu, frames, jankyPercent: janky ? Number(janky[2]) : null };
    const cpuMed = cpu.length ? [...cpu].sort((a, b) => a - b)[Math.floor(cpu.length / 2)] : 0;
    check('memory under 450 MB', pssKb > 0 && pssKb < 450 * 1024, `${resources.pssMb} MB`);
    // an emulator that draws in software spends the processor on every frame, whatever the app does (74.1 % now, 74.2 % for the released b149.110, side by side
    // on one machine, 23 Dec): there the number is kept for the record only, and np-cpu-android.mjs --against <beta> is the comparison that counts
    const gl = /^\s*GLES:.*$/m.exec(sh('dumpsys SurfaceFlinger', { quiet: true }))?.[0].trim() ?? 'no GLES line', software = /SwiftShader|llvmpipe|softpipe/i.test(gl);
    resources.drawnBy = gl;
    if (software) check('CPU while playing with Now Playing open (for the record: drawn in software; np-cpu-android.mjs --against <beta> compares)', true, `${cpu.join(', ')} %; ${gl}`);
    else check('CPU while playing with Now Playing open under 60 % of a core (median)', cpuMed < 60, `${cpu.join(', ')} %; ${gl}`);
    check('threads while playing with Now Playing open (for the record)', true, threads.join(' // '));
    // the readings above start 2 s after Play, while a big queue is still going in; steady playing is what a battery feels: 20 s in, for the record
    await sleep(15000);
    const steady = [];
    for (let i = 0; i < 5; i++) { const t = sh(`top -b -n 1 -o %CPU,ARGS`, { quiet: true }).split('\n').find((l) => l.includes(PKG) && !l.includes(':')); if (t) steady.push(Number(t.trim().split(/\s+/)[0]) || 0); await sleep(1000); }
    const steadyMed = steady.length ? [...steady].sort((a, b) => a - b)[Math.floor(steady.length / 2)] : 0;
    check('CPU 20 s into a song with Now Playing open (for the record)', true, steady.join(', ') + ` % (median ${steadyMed})`);
    key('KEYCODE_MEDIA_PAUSE');
  } catch (e) { console.error('[smoke] resources not read', e.message); }

  // 9. crashes and ANRs
  const crash = sh('logcat -b crash -d', { quiet: true }).split('\n').filter((l) => l.trim() && !/^-+ beginning/.test(l));
  const procs = [...new Set(crash.map((l) => /Process: ([\w.:]+)/.exec(l)?.[1]).filter(Boolean))];
  check('no crash of FLACie in the crash buffer', !crash.some((l) => /app\.flacie|com\.ipodemu/.test(l)), `processes in the crash buffer: ${procs.join(', ') || 'none'}`);
  check('crash buffer is completely clean (system processes included)', crash.length === 0, crash.slice(0, 4).join(' / '));
  const anr = sh('logcat -d -b main,system', { quiet: true }).split('\n').filter((l) => /ANR in app\.flacie|isn't responding.*app\.flacie/.test(l));
  check('no ANR in FLACie', anr.length === 0, anr.slice(0, 3).join(' / '));
  const gate = sh('logcat -d -s FLACieGate', { quiet: true }).split('\n').filter((l) => /FLACieGate/.test(l));
  fs.writeFileSync(path.join(SHOTS, 'gate-smoke.txt'), gate.join('\n'));
  return { gateLines: gate.length, systemUiAnrDialogsDismissed: anrCount, versionName: ver };
}

const result = { startedAt: new Date().toISOString(), checks, groups: ONLY.includes('all') ? ['all'] : ['core', ...GROUPS.filter(runs)] };
try { Object.assign(result, await main()); }
catch (e) { result.error = String(e?.stack ?? e); console.error('SMOKE FAILED', e); shot(S('99-failed')); }
finally {
  result.finishedAt = new Date().toISOString();
  result.timings = timings;
  try {
    const med = (a) => a.length ? [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] : null;
    const md = arg('speed-out', path.join(here, '..', '..', '..', 'docs', 'audit', 'speed-phone.md'));
    fs.writeFileSync(md, `# Speed report (phone, emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label ${arg('label', '')}) on ${result.finishedAt}. Times in ms, read through adb (coarse: each read is a few hundred ms).

| what | median | all |
|---|---|---|
`
      + Object.entries(timings).map(([k, v]) => `| ${k} | ${med(v) ?? '-'} | ${v.join(', ')} |`).join('\n') + '\n');
  } catch (e) { console.error('speed-phone.md not written', e); }
  try {
    if (resources) fs.writeFileSync(path.join(here, '..', '..', '..', 'docs', 'audit', 'resources-phone.md'), `# What the phone app costs (emulator, mock library)

Written by ipodsync/tools/loadtest/smoke-android.mjs (label ${arg('label', '')}) on ${result.finishedAt}. An emulator on a 4-core PC: compare runs, not phones.

| what | value |
|---|---|
| memory (total PSS) | ${resources.pssMb} MB |
| CPU while playing, Now Playing open (% of one core, 5 reads) | ${resources.cpuWhilePlaying.join(', ')} |
| frames drawn over the run | ${resources.frames} |
| slow frames (janky, GPU) | ${resources.jankyPercent ?? '-'} % |
`);
    result.resources = resources;
  } catch (e) { console.error('resources-phone.md not written', e); }
  result.passed = checks.filter((c) => c.pass).length; result.failed = checks.filter((c) => !c.pass).length;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(result, null, 1));
  console.error(`smoke: ${result.passed} passed, ${result.failed} failed${result.error ? ', ERROR' : ''}; groups ${result.groups.join(',')}; wrote ${OUT}`);
  stopMock();
  process.exit(result.error || result.failed ? 1 : 0);
}
