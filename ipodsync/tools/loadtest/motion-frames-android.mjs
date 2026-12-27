// Is the phone's motion as smooth and as quick as before (3f7, 3f5, 3f3, 3e8)? Two or more builds in turn on one emulator, the same steps for each:
// a song's menu and the account opened, the player opened, the Songs list flung, the bar carried, the chip pulled, all with a song playing. Numbers from Android's own frame clock
// (gfxinfo framestats), so what adb takes does not count. GitHub's emulators draw in software: only a PC's say anything about lag.
//   on GitHub, the newest beta beside this branch, each order on an emulator of its own (the app thread's numbers compare there too):
//   check.mjs --walk "motion-frames-android.mjs --rounds 1" "motion-frames-android.mjs --rounds 1 --first new"
//   set MF_APKS=old.apk,new.apk (and MF_ROUNDS), then heavy.ps1 ... run-android.ps1 -Motion -Apk <old.apk> -Driver motion-frames-android.mjs
// The check that judges (3f3, 3f5, 3f7): one installed build per run, a release first and then this one, by page-android.mjs:
//   check.mjs --walk "page-android.mjs --run motion-frames-android.mjs --old v1.0.0-b149.113"
//   check.mjs --walk "page-android.mjs --run motion-frames-android.mjs --only player --old v1.0.0-b149.115"   Now Playing: opened, closed, standing with a song on, Up next flung (4d4, 3h3a, 4j4)
// The first run writes its numbers down, the second fails where a median is worse than [MAY] allows (see [judged] below).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, onScreen, has, find, label, tapAt, tapNode, key, mediaSession, shot } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : process.env['MF_' + k.toUpperCase()] ?? d; };
const here = path.dirname(fileURLToPath(import.meta.url)), PKG = 'app.flacie', PORT = Number(arg('port', 8297)), SHOTS = arg('shots', '.');
const APKS = String(process.env.MF_APKS ?? '').split(',').filter(Boolean), ROUNDS = Number(arg('rounds', 2)), SWAP = arg('first', 'old') === 'new' ? 1 : 0, OPENS = 9;
if (arg('adb')) setAdb(arg('adb')); requireEmulator();
// (set by page-android.mjs --old: 'old' or 'new', the build that is installed now)
const BUILD = process.env.WALK_BUILD ?? '';
if (!BUILD && APKS.length < 2) { console.log('FAIL nothing to compare: set MF_APKS=old.apk,new.apk'); process.exit(2); }
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '2000', '--streamms', '1500'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(`http://127.0.0.1:${PORT}`);

const reset = () => sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
/** The last frames drawn (Android keeps 120 a window): when each was meant to start, ms of work on the app's own thread, ms from start to shown, and whether it was late.
 *  [first]: with a new window's first frame, which Android marks as unlike the rest: a menu's opening counts it. */
function frames(first = false) {
  return sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => {
    const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','), c = (n) => h.indexOf(n); if (c('FrameCompleted') < 0) return [];
    return l.slice(1).map((r) => r.split(',').map(Number)).filter((r) => (first || r[c('Flags')] === 0) && r[c('FrameCompleted')] > 0 && r[c('FrameCompleted')] < 1e18).map((r) => {
      const v = (n) => r[c(n)] / 1e6;
      return { at: v('IntendedVsync'), end: v('FrameCompleted'), ui: v('SyncQueued') - v('HandleInputStart'), whole: v('FrameCompleted') - v('IntendedVsync'),
        compose: v('PerformTraversalsStart') - v('HandleInputStart'), late: c('FrameDeadline') >= 0 ? r[c('FrameCompleted')] > r[c('FrameDeadline')] : v('FrameCompleted') - v('IntendedVsync') > 16.7 };
    });
  }).sort((a, b) => a.at - b.at);
}
const q = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };
const all = {};
const keep = (name, what, l) => ((all[name] ??= {})[what] ??= []).push(...l);

const seen = (re, lo = 0, hi = 1e9) => (dump() ?? []).find((n) => re.test(label(n)) && n.cy > lo && n.cy < hi);
/** Looked for until it is there. With a song playing the screen may never stand still and can't be read then: it was looked for once, and "account: no button" was
 *  such a screen (24 Dec). After three tries the song rests while it is looked for, and plays on afterwards. */
async function there(re, what, lo, hi) {
  let x = null, rests = false;
  for (let i = 0; i < 8 && !(x = seen(re, lo, hi)); i++) { if (i === 2 && mediaSession().state === 3) { sh('cmd media_session dispatch pause', { quiet: true }); rests = true; } await sleep(1500); }
  const why = x ? '' : onScreen();
  if (rests) { sh('cmd media_session dispatch play', { quiet: true }); for (let i = 0; i < 20 && mediaSession().state !== 3; i++) await sleep(300); await sleep(1500); }
  if (!x) throw new Error(`${what} is not there; ${why}`); return x;
}
const nav = async (n) => { tapNode(await there(new RegExp(`^${n}$`), `the tab ${n}`, 2000)); await sleep(1800); };
async function openEach(name, what, btn, isOpen) {
  let bad = 0; const b0 = await btn();
  // (the first one also makes the menu's code warm: it is not counted)
  for (let i = 0; i <= OPENS; i++) {
    reset(); tapAt(b0.cx, b0.cy); await sleep(900);
    const f = frames(true); if (i > 0) keep(name, what, f);
    // counted from the first frame the press caused to the last one of the opening
    if (i > 0 && f.length) { keep(name, `${what}: worst frame`, [{ ui: Math.max(...f.map((x) => x.ui)), whole: Math.max(...f.map((x) => x.whole)), late: false }]); }
    if (i === OPENS) { let u = null; for (let k = 0; k < 5 && !(u = dump()); k++) await sleep(800); if (!u) console.log(`NOTE ${what}: ${onScreen()}`); else if (!isOpen(u)) bad++; }
    if (i === OPENS) shot(path.join(SHOTS, `${name}-${what.replace(/\W+/g, '-')}.png`));
    key('KEYCODE_BACK'); await sleep(700);
  }
  if (bad) throw new Error(`${what} did not open`);
}

/** How much worse than the build before a median may be. A software-drawing emulator's numbers move by about this between two equal runs. */
const MAY = { ms: (was) => was * 1.25 + 50, work: (was) => was * 1.25 + 2, late: (was) => was + 15 };
const mid = (l) => q(l.filter((x) => Number.isFinite(x)), .5);
/** One repeat of a move: the app thread's ms (median and 90th percentile) and the share of late frames. */
const ofFrames = (f) => ({ work: q(f.map((x) => x.ui), .5), work90: q(f.map((x) => x.ui), .9), late: 100 * f.filter((x) => x.late).length / (f.length || 1), frames: f.length });

/** The installed build alone: menus opened with nothing playing (a still page, so the last frame is the menu standing), then the bar carried and the
 *  list flung with a song playing. Each move eight times, the number is the median of the repeats. */
async function judged() {
  const file = path.join(SHOTS, '..', 'frames-before.json'), REPEATS = 8, got = {};
  if (BUILD === 'old') fs.rmSync(file, { force: true });
  const before = BUILD === 'new' && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (BUILD === 'new' && !before) console.log('FAIL nothing to compare with: the run of the build before wrote no numbers');
  let bad = before || BUILD !== 'new' ? 0 : 1;
  const done = (move, reps) => {
    const now = got[move] = Object.fromEntries(Object.keys(reps[0] ?? {}).map((k) => [k, mid(reps.map((x) => x[k]))]));
    if (BUILD === 'old') fs.writeFileSync(file, JSON.stringify(got));
    const n = (v) => Number.isFinite(v) ? v.toFixed(1) : '-';
    console.log(`  ${move}, ${reps.length} times: ` + (now.first !== undefined ? `press to first frame ${n(now.first)} ms, to standing ${n(now.still)} ms; ` : '') +
      `app thread p50 ${n(now.work)} / p90 ${n(now.work90)} ms, late ${n(now.late)} % of ${n(now.frames)} frames`);
    const check = (what, ok, more) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${move}: ${what} ${more}`); };
    if (BUILD !== 'new') return;
    check('measured at least five times', reps.length >= 5 && now.frames > 0, `(${reps.length})`);
    const was = before?.[move];
    if (!was) { if (before) check('measured on the build before too', false, ''); return; }
    for (const [k, what, rule, unit] of [['first', 'press to first frame', 'ms', 'ms'], ['still', 'press to the menu standing', 'ms', 'ms'], ['work', "the app thread's median per frame", 'work', 'ms'], ['late', 'late frames', 'late', '%']])
      if (now[k] !== undefined) check(`${what} is not worse than before`, now[k] <= MAY[rule](was[k]), `(${n(now[k])} ${unit}, before ${n(was[k])}, at most ${n(MAY[rule](was[k]))})`);
  };

  const scales = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'];
  for (const s of scales) sh(`settings put global ${s} 1`);
  sh(`cmd package compile -m speed -f ${PKG}`, { quiet: true, timeout: 300000 });
  await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway();
  const t0 = Date.now();

  // the time of the last touch, by the clock the frames are stamped with; Android writes a touch down only when it goes to another window than the one
  // before, so the status bar is touched in between
  const touched = () => Number(/(\d+\.\d+).*input_interaction/.exec(sh('logcat -d -b events -v monotonic', { quiet: true }).split('\n').find((l) => /input_interaction/.test(l)) ?? '')?.[1] ?? NaN) * 1000;
  /** [first]: done before each press (a page to be closed is opened there); [back]: how it is put as it was. */
  async function menu(move, btn, isOpen, first = null, back = () => key('KEYCODE_BACK')) {
    const reps = []; let shut = 0; await first?.(); const b = await btn();
    // (the first one makes the menu's code warm: it is not counted)
    for (let i = 0; i <= REPEATS; i++) {
      if (i > 0) await first?.();
      tapAt(540, 20); await sleep(500); sh('logcat -b events -c', { quiet: true }); reset(); tapAt(b.cx, b.cy); await sleep(1800);
      const t = touched(), f = frames(true).filter((x) => x.end > t && x.end < t + 1500), ends = f.map((x) => x.end);
      let u = null; for (let k = 0; k < 3 && !(u = dump()); k++) await sleep(700);
      if (!u || !isOpen(u)) shut++; else if (i > 0 && ends.length) reps.push({ first: Math.min(...ends) - t, still: Math.max(...ends) - t, ...ofFrames(f) });
      if (i === REPEATS) shot(path.join(SHOTS, `frames-${move.replace(/\W+/g, '-')}.png`));
      back(); await sleep(900);
    }
    if (shut > 2) throw new Error(`${move} did not open ${shut} times; ${onScreen()}`);
    done(move, reps);
  }

  const PLAYER = arg('only') === 'player';
  await nav('Library');
  if (!PLAYER) await menu('the account menu', () => there(/^Account(:|$)/, 'the account button'), (u) => has(u, 'Sign out'));
  let songs = null; for (let i = 0; i < 7 && !(songs = seen(/^Songs$/, 300, 2050)); i++) { sh('input swipe 540 1600 540 900 400'); await sleep(1000); }
  if (!songs) throw new Error('no Songs tile'); tapNode(songs); await sleep(8000);
  let row = null; for (let i = 0; i < 8 && !(row = seen(/^Song \d+$/, 700, 1800)); i++) await sleep(3000); if (!row) throw new Error('no song');
  if (!PLAYER) await menu("a song's menu", () => there(/^More (options )?for /, "a song's More", 700, 1700), (u) => has(u, 'Play next') || has(u, 'Add to playlist'));

  tapAt(500, row.cy); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(300); await sleep(6000);
  if (mediaSession().state !== 3) throw new Error('nothing plays');
  // the song plays while a move is measured and rests while the screen is read: a playing screen may never stand still enough to be read
  const play = async (on) => { sh(`cmd media_session dispatch ${on ? 'play' : 'pause'}`, { quiet: true }); for (let i = 0; i < 20 && (mediaSession().state === 3) !== on; i++) await sleep(300); await sleep(700); };
  async function moved(move, act, wrong) {
    const reps = []; let spoiled = 0;
    for (let i = 0; i <= REPEATS; i++) {
      await play(true); reset(); act(); const f = frames(); await sleep(900); await play(false);
      // (a stalled emulator hands a drag on as a long press or a tap, which opens something over the page: closed, that time not counted)
      if ((dump() ?? []).some((n) => wrong.test(label(n)))) { if (++spoiled > 5) throw new Error(`${move}: six times it came as a press; ${onScreen()}`); key('KEYCODE_BACK'); await sleep(1300); i--; }
      else if (i > 0 && f.length) reps.push(ofFrames(f));
    }
    if (spoiled) console.log(`NOTE ${move}: ${spoiled} times it came as a press`);
    done(move, reps);
  }
  await play(false);
  if (PLAYER) {
    const isNp = (u) => has(u, 'Close Now Playing'), theBar = async () => ({ ...(await there(/\. Open Now Playing$/, 'the bar')), cx: 290 }), at = await theBar();
    const open = async () => { for (let i = 0; i < 4; i++) { if (isNp(dump() ?? [])) return; tapAt(at.cx, at.cy); await sleep(1800); } throw new Error('Now Playing does not open; ' + onScreen()); };
    await menu('Now Playing opened', theBar, isNp);
    await menu('Now Playing closed', () => there(/^Close Now Playing$/, 'its Close'), (u) => !isNp(u) && u.some((n) => /\. Open Now Playing$/.test(label(n))), open, () => { });
    await open();
    // two seconds of it standing there with the song on: the cover's breathing, the seek bar, the clock
    const still = []; for (let i = 0; i <= REPEATS; i++) { await play(true); reset(); await sleep(2000); const f = frames(); await play(false); if (i > 0 && f.length) still.push(ofFrames(f)); }
    done('Now Playing with a song on', still);
    tapNode(await there(/^Up next/i, 'Up next', 1900)); await sleep(2500); shot(path.join(SHOTS, 'frames-up-next.png'));
    const flung = []; for (let i = 0; i <= REPEATS; i++) { reset(); for (let k = 0; k < 3; k++) sh(`input swipe 540 ${i % 2 ? '900 540 1600' : '1600 540 900'} 120`); const f = frames(); await sleep(900); if (i > 0 && f.length) flung.push(ofFrames(f)); }
    done('Up next flung', flung);
    console.log(`measured in ${Math.round((Date.now() - t0) / 1000)} s`); return bad;
  }
  const bar = await there(/\. Open Now Playing$/, 'the bar');
  // carried up and let go near home (126 dp up: it takes 140 to put it away), so it is there again for the next time
  await moved('the bar carried', () => sh(`input swipe 330 ${bar.cy} 390 ${bar.cy - 330} 1100`), /^(Stop playing|Close Now Playing)$/);
  await there(/\. Open Now Playing$/, 'the bar, carried and let go,');
  await moved('the songs list flung', () => { for (let k = 0; k < 3; k++) sh('input swipe 540 1600 540 700 120'); }, /^Close Now Playing$/);
  console.log(`measured in ${Math.round((Date.now() - t0) / 1000)} s`);
  return bad;
}
if (BUILD) process.exit(await judged() ? 1 : 0);

for (let r = 0; r < ROUNDS; r++) for (const apk of ((r + SWAP) % 2 ? [...APKS].reverse() : APKS)) {
  const name = path.basename(apk).replace(/\.apk$/, ''), t0 = Date.now();
  adb(['uninstall', PKG], { quiet: true }); adb(['install', '-r', apk], { timeout: 300000 });
  sh(`cmd package compile -m speed -f ${PKG}`, { quiet: true, timeout: 300000 });   // both builds compiled whole, so neither is measured half warm
  await signIn(`http://10.0.2.2:${PORT}`); await welcomeAway();
  await nav('Library'); let songs = null; for (let i = 0; i < 7 && !(songs = seen(/^Songs$/, 300, 2050)); i++) { sh('input swipe 540 1600 540 900 400'); await sleep(1000); }
  if (!songs) throw new Error('no Songs tile'); tapNode(songs); await sleep(8000);
  let row = null; for (let i = 0; i < 8 && !(row = seen(/^Song \d+$/, 700, 1800)); i++) await sleep(3000); if (!row) throw new Error('no song');
  tapAt(500, row.cy); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(300); await sleep(6000);
  if (mediaSession().state !== 3) throw new Error('nothing plays');
  await openEach(name, 'song menu', () => there(/^More (options )?for /, "a song's More", 700, 1700), (u) => has(u, 'Play next') || has(u, 'Add to playlist'));
  // the bar carried up and let go near home, by turns, eight times; Android keeps two seconds of frames, so they are read after each
  const bar = await there(/\. Open Now Playing$/, 'the bar'); const x = 330, y = bar.cy;
  // (on GitHub's slow emulator the finger's first move came so late that the press counted as a long one, and the bar's panel or Now Playing lay over the page, 24 Dec: closed, that time not counted)
  let held = 0;
  for (let i = 0; i <= 8; i++) {
    reset(); sh(`input swipe ${x} ${y} ${x + 60} ${y - 330} 1100`); const f = frames(); await sleep(900);
    const over = (dump() ?? []).some((n) => /^(Stop playing|Close Now Playing)$/.test(label(n)));
    if (over) { if (++held > 5) throw new Error('the bar carried: a long press six times'); key('KEYCODE_BACK'); await sleep(1300); i--; } else if (i > 0) keep(name, 'bar carried', f);
  }
  if (held) console.log(`NOTE ${name}: ${held} of the pulls came as a long press`);
  await there(/\. Open Now Playing$/, 'the bar, carried and let go,');
  // and the chip at the top: the bar put away, the chip pulled down slowly less than a third of the way (it goes back up), eight times; then far down, and it is the bar again
  // (up to three times, slower each time: a stalled emulator makes one jump of it, which is no pull, and the bar stays; as with the chip below, 27 Dec)
  for (let i = 0; i < 3; i++) { sh(`input swipe ${x} ${y} ${x + 160} ${y - 900} ${700 + 600 * i}`); await sleep(1800); if ((dump() ?? []).some((n) => /Hold for the song menu/.test(label(n)) && n.cy < 500)) break; console.log(`NOTE ${name}: pull ${i + 1} of the bar did not make the chip`); }
  const chip = await there(/Hold for the song menu/, 'the chip', 0, 500);
  for (let i = 0; i <= 8; i++) { reset(); sh(`input swipe ${chip.cx} ${chip.cy} ${chip.cx - 60} ${chip.cy + 330} 1100`); const f = frames(); if (i > 0) keep(name, 'chip pulled', f); await sleep(900); }
  await there(/Hold for the song menu/, 'the chip, pulled a little and let go,', 0, 500);
  // (`input swipe` sends its moves by the clock: when a slow emulator stalls there is one at the start and then the finger is up, which is no pull, 24 Dec. Twice more then; an app that can't do it fails all three)
  for (let i = 0; i < 3; i++) {
    sh(`input swipe ${chip.cx} ${chip.cy} ${chip.cx - 200} ${chip.cy + 1300} ${700 + 600 * i}`); await sleep(1800);
    const u = dump(); if (!u || !u.some((n) => /Hold for the song menu/.test(label(n)))) break;
    console.log(`NOTE ${name}: pull ${i + 1} of the chip did not bring the bar back`);
  }
  await there(/\. Open Now Playing$/, 'the bar the chip was pulled into');
  // (three quick swipes: a stalled emulator hands one on as a tap where it ended, which plays that song, and a second one on it opens Now Playing over the list, 24 Dec twice.
  // Closed then, that time not counted, as with the bar above)
  let taps = 0;
  for (let i = 0; i <= 8; i++) {
    reset(); for (let k = 0; k < 3; k++) sh(`input swipe 540 1600 540 700 120`); const f = frames(); await sleep(300);
    if ((dump() ?? []).some((n) => /^Close Now Playing$/.test(label(n)))) { if (++taps > 5) throw new Error('Songs flung: Now Playing opened six times'); key('KEYCODE_BACK'); await sleep(1300); i--; } else if (i > 0) keep(name, 'Songs flung', f);
  }
  if (taps) console.log(`NOTE ${name}: ${taps} of the flings came as a tap`);
  // the player growing out of the bar, its cover flying into the big one (24 Dec: the flight no longer lays the whole app out twice)
  await openEach(name, 'player opened', async () => ({ ...(await there(/\. Open Now Playing$/, 'the bar')), cx: 290 }), (u) => has(u, 'Close Now Playing'));   // (on the song's name: the bar's middle is the DJ's button)
  await nav('Home'); await sleep(2500);
  await openEach(name, 'account', () => there(/^Account(:|$)/, 'the account button'), (u) => has(u, 'Sign out'));
  if (mediaSession().state !== 3) console.log(`NOTE ${name} round ${r + 1}: the song had stopped before the end`);
  console.log(`${name} round ${r + 1} done in ${Math.round((Date.now() - t0) / 1000)} s`);
}
console.log('\nwhat               build                 frames  late   app thread p50 / p90 / p95 / max ms   shown after p50 / p90 / p95 ms');
for (const what of Object.keys(Object.values(all)[0])) for (const name of Object.keys(all)) {
  const f = all[name][what] ?? [], u = f.map((x) => x.ui), w = f.map((x) => x.whole), n = (v) => v.toFixed(1).padStart(5);
  console.log(`${what.padEnd(18)} ${name.padEnd(22)} ${String(f.length).padStart(5)} ${(100 * f.filter((x) => x.late).length / (f.length || 1)).toFixed(1).padStart(5)}%  ${n(q(u, .5))} /${n(q(u, .9))} /${n(q(u, .95))} /${n(Math.max(...u))}        ${n(q(w, .5))} /${n(q(w, .9))} /${n(q(w, .95))}`);
}
// (on GitHub the same, short, on the run's own page: a PC without gh can't read the log)
if (process.env.GITHUB_ACTIONS) for (const what of Object.keys(Object.values(all)[0])) console.log(`::notice title=frames::${what}, app thread p50/p90/max, late: ` + Object.keys(all).map((name) => {
  const f = all[name][what] ?? [], u = f.map((x) => x.ui); return `${name} ${q(u, .5).toFixed(1)}/${q(u, .9).toFixed(1)}/${Math.max(...u).toFixed(1)} ms ${Math.round(100 * f.filter((x) => x.late).length / (f.length || 1))}% of ${f.length}`;
}).join(' | '));
process.exit(0);
