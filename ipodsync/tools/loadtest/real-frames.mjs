// How smooth the phone app moves on a REAL phone (4t4): installed builds side by side, by turns, the same moves in each, read from Android's own frame clock (gfxinfo framestats).
//   node real-frames.mjs --apps app.flacie,app.flacie.trial [--serial <adb serial>] [--times 6] [--only "player|menu|list|page|account"] [--compile] [--out file.json]
// Both must be signed in, with a song in the player. Nothing is played: make the phone silent first (phone-quiet.sh). About a minute for two builds and one kind of move.
//   --at "Lyrics:211,2887;More:1228,2887": Now Playing stays open and each of these places on it is pressed, then closed with Back (the places: uiautomator dump, in pixels).
//   --first "1228,2887;500,2625": presses on the open player before those places (a sheet in a sheet). A place written 300,900>1100,900 is a finger drawn over it, and back.   --only dial: Home's dial turned by a finger.
//   --playing: play is pressed first and the song has to run on, before and after the moves (without it the song stands still: the app is started anew).
//   --compile: after installing a build, once: both are made ready the same way, or the older one wins by having been used more (half a minute).
//   A tablet without having one: adb shell wm density 240 first (a 1440 wide phone then shows the tablet's two columns), wm density reset after.
//   press    ms from the finger to the first picture of the move          span   ms from the finger to the last one
//   late     share of pictures that missed their turn on the screen       worst  ms of the slowest one
//   work     ms the app's own thread needed for a picture, middle and the slowest tenth
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const APPS = arg('apps', 'app.flacie,app.flacie.trial').split(','), SERIAL = arg('serial', ''), TIMES = +arg('times', 6), ONLY = new RegExp(arg('only', '.')), OUT = arg('out', '');
const ADB = process.env.ADB ?? (process.env.LOCALAPPDATA ? process.env.LOCALAPPDATA + '/Android/Sdk/platform-tools/adb.exe' : 'adb');
const sh = (c) => execFileSync(ADB, [...(SERIAL ? ['-s', SERIAL] : []), 'shell', c], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 60000, stdio: ['ignore', 'pipe', 'ignore'] }).replaceAll('\r', '');
const [W, H] = sh('wm size').match(/(\d+)x(\d+)\s*$/).slice(1).map(Number);
const q = (l, p) => { const s = l.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : NaN; };

function look() {
  const x = sh('uiautomator dump /sdcard/rf.xml >/dev/null 2>&1; cat /sdcard/rf.xml; rm -f /sdcard/rf.xml');
  return [...x.matchAll(/<node [^>]*>/g)].map(([n]) => { const g = (k) => n.match(new RegExp(` ${k}="([^"]*)"`))?.[1] ?? '', b = g('bounds').match(/\d+/g).map(Number);
    return { t: g('content-desc') || g('text'), left: b[0], x: (b[0] + b[2]) >> 1, y: (b[1] + b[3]) >> 1 }; }).filter((n) => n.t);
}
function find(re, lo = 0, hi = H) { for (let i = 0; i < 4; i++) { const all = look(), n = all.find((n) => re.test(n.t) && n.y > lo && n.y < hi); if (n) return n; if (i === 3) throw new Error(`${re} is not there; on the screen: ${all.slice(0, 12).map((n) => n.t).join(' | ')}`); sh('sleep 1'); } }

/** One move: the status bar is touched first, so that Android writes down when the finger comes to the app. */
function move(app, press, wait = 1.1) {
  const o = sh(`input tap ${W >> 1} 12; sleep 0.3; logcat -b events -c; dumpsys gfxinfo ${app} reset >/dev/null; ${press}; sleep ${wait}; logcat -d -b events -v monotonic | grep input_interaction | tail -n 1; dumpsys gfxinfo ${app} framestats`);
  const t = Number(/(\d+\.\d+).*input_interaction/.exec(o)?.[1] ?? NaN) * 1000, f = [];
  for (const part of o.split('---PROFILEDATA---')) {
    const l = part.trim().split('\n'), h = l[0].split(','), c = (n) => h.indexOf(n); if (c('FrameCompleted') < 0) continue;
    for (const r of l.slice(1).map((x) => x.split(',').map(Number))) { const v = (n) => r[c(n)] / 1e6; if (!(r[c('FrameCompleted')] > 0 && r[c('FrameCompleted')] < 1e18) || v('FrameCompleted') < t) continue;
      f.push({ end: v('FrameCompleted'), whole: v('FrameCompleted') - v('IntendedVsync'), work: v('SyncQueued') - v('HandleInputStart'), late: r[c('FrameCompleted')] > r[c('FrameDeadline')] }); }
  }
  if (!f.length) return null; f.sort((a, b) => a.end - b.end);
  return { press: f[0].end - t, span: f.at(-1).end - t, late: 100 * f.filter((x) => x.late).length / f.length, worst: Math.max(...f.map((x) => x.whole)), work: q(f.map((x) => x.work), .5), work90: q(f.map((x) => x.work), .9), frames: f.length };
}
const PLAYING = process.argv.includes('--playing');
const got = {}, tap = (n) => `input tap ${n.x} ${n.y}`, BACK = 'input keyevent KEYCODE_BACK';
function each(app, name, press, undo, undoName, wait) {
  for (let i = 0; i <= TIMES; i++) for (const [n, p] of [[name, press], [undoName, undo]]) {   // (the first time makes the code warm: not counted)
    if (!n) { if (p) sh(`${p}; sleep 0.6`); continue; }
    const r = move(app, p, wait); if (i && r) ((got[n] ??= {})[app] ??= []).push(r);
  }
}
for (const s of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) { const v = sh(`settings get global ${s}`).trim(); if (v !== '1' && v !== '1.0' && v !== 'null') console.log(`NOTE ${s} is ${v}, not 1`); }
process.on('exit', () => {   // (also when a later move fails: what was measured is not lost)
const n = (l, k) => { const v = l.map((x) => x[k]); return `${q(v, .5).toFixed(k.startsWith('work') ? 1 : 0)} (${Math.min(...v).toFixed(0)}..${Math.max(...v).toFixed(0)})`; };
for (const [name, by] of Object.entries(got)) for (const app of APPS) if (by[app]) console.log(`${name.padEnd(24)} ${app.padEnd(18)} ` + ['press', 'span', 'late', 'worst', 'work', 'work90', 'frames'].map((k) => `${k} ${n(by[app], k)}`).join('  '));
if (OUT) fs.writeFileSync(OUT, JSON.stringify(got, null, 1));
});
for (const app of APPS) {
  sh(`${APPS.map((a) => `am force-stop ${a}`).join('; ')}; ${process.argv.includes('--compile') ? `cmd package compile -m speed -f ${app} >/dev/null; ` : ''}am start -W -n ${app}/com.ipodemu.ui.MainActivity >/dev/null; sleep 4`);
  if (PLAYING) { const at = () => +(/state=PLAYING\(3\), position=(\d+)/.exec(sh('dumpsys media_session'))?.[1] ?? -1); sh(`${tap(find(/^Play$/, H * .8))}; sleep 5`); const a = at(); sh('sleep 2'); if (a < 0 || at() <= a) throw new Error(`${app}: no song plays`); }
  if (arg('at')) {
    sh(`input tap ${W * .3 | 0} ${find(/Open Now Playing$/).y}; sleep 1.5`);
    for (const p of arg('first', '').split(';').filter(Boolean)) sh(`input tap ${p.replace(',', ' ')}; sleep 1.5`);
    for (const a of arg('at').split(';')) { const [, n, x, y, x2, y2] = /^(.+):(\d+),(\d+)(?:>(\d+),(\d+))?$/.exec(a); if (x2) each(app, `${n} there`, `input swipe ${x} ${y} ${x2} ${y2} 600`, `input swipe ${x2} ${y2} ${x} ${y} 600`, `${n} back`, .5); else each(app, `${n} opens`, `input tap ${x} ${y}`, BACK, `${n} closes`, .9); }
    sh(`am force-stop ${app}`); continue;
  }
  const tab = (n) => find(new RegExp(`^${n}$`), H * .9), home = tab('Home'), lib = tab('Library');
  if (ONLY.test('page')) each(app, 'Home to Library', tap(lib), tap(home), 'Library to Home');
  sh(`${tap(home)}; sleep 1`);
  if (ONLY.test('account')) each(app, 'the account menu opens', tap(find(/^Account(:|$)/)), BACK, 'the account menu closes');
  // (closed with Back: an open player may never stand still, and can't be read then)
  if (ONLY.test('player')) each(app, 'Now Playing opens', `input tap ${W * .3 | 0} ${find(/Open Now Playing$/).y}`, BACK, 'Now Playing closes');
  if (/dial/.test(arg('only', ''))) { const d = look().find((n) => n.t === 'Your playlists') ?? { x: W / 2, y: H * .42 }, y = d.y | 0, s = Math.min(W * .3, d.x * .6), l = d.x - s | 0, r = d.x + s | 0; each(app, "Home's dial turned left", `input swipe ${r} ${y} ${l} ${y} 250`, `input swipe ${l} ${y} ${r} ${y} 250`, "Home's dial turned right", 1.6); }
  if (/menu|list/.test(arg('only', 'menu'))) {
    const more = /^More (options )?for /;
    for (let i = 0; i < 2 && !(i && look().some((n) => more.test(n.t))); i++) { sh(`${tap(lib)}; sleep 2`); const t = find(/, \d\d+ songs$/, H * .1, H * .8); sh(`input tap ${t.left + 40} ${t.y}; sleep 4`); }   // (on its cover: the middle of the wide card is a song, which would play; pressed again when its list did not open)
    if (ONLY.test('menu')) each(app, "a song's menu opens", tap(find(more, H * .3, H * .75)), BACK, "a song's menu closes");
    if (ONLY.test('list')) each(app, 'a playlist flung', `input swipe ${W >> 1} ${H * .75 | 0} ${W >> 1} ${H * .3 | 0} 120`, '', '', 1.6);
  }
  if (PLAYING && !/state=PLAYING\(3\)/.test(sh('dumpsys media_session'))) throw new Error(`${app}: the song stopped on the way`);
  sh(`am force-stop ${app}`);
}
