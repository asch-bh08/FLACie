// What the phone app feels like once it is open (24 Dec, 4i2), for cold-start.mjs --feel: how long a page takes to open, late frames while a list scrolls, a tap on
// a song to its sound, and memory. One line per number, "NUMBER <build> | <what> | <middle> <unit> | <all of them>", so two builds lie side by side.
//   A page: from the first frame after the tap to the last new one in the second after it (the phone's animations are off, so the last one is the page with its covers).
//   A song: Android's own media session says where the song is and when that was, so the moment it began is known to a few ms however slowly it is asked.
import path from 'node:path';
import { sh, sleep, dump, label, tapAt, tapNode, key, onScreen, noSong, shot } from './adbui.mjs';

/** The frames of `dumpsys gfxinfo <app> framestats`, in ms: when each was due, when it was done. */
export function frames(text) {
  const out = []; let at = null;
  for (const l of text.split('\n').map((x) => x.trim())) {
    if (l.startsWith('Flags,')) { const h = l.split(','); at = { due: h.indexOf('IntendedVsync'), done: h.indexOf('FrameCompleted') }; continue; }
    if (l.startsWith('---')) { at = null; continue; }
    if (!at || !/^\d+,/.test(l)) continue;
    const c = l.split(','), due = Number(c[at.due]) / 1e6, done = Number(c[at.done]) / 1e6;
    if (due > 0 && done >= due && done - due < 60000) out.push({ due, done });   // (a frame not finished yet has no end, or the largest number there is)
  }
  return out.sort((a, b) => a.due - b.due);
}
/** Where each frame's time went, from the same lines, in ms: [ui] the app's own thread (building, laying out, noting what to draw), [draw] the drawing itself, [all] from when it was due. */
export function parts(text) {
  const out = []; let h = null;
  for (const l of text.split('\n').map((x) => x.trim())) {
    if (l.startsWith('Flags,')) { h = l.split(','); continue; }
    if (l.startsWith('---')) { h = null; continue; }
    if (!h || !/^\d+,/.test(l)) continue;
    const c = l.split(','), at = (n) => Number(c[h.indexOf(n)]) / 1e6, due = at('IntendedVsync'), ui = at('SyncQueued') - at('HandleInputStart'), draw = at('FrameCompleted') - at('SyncStart'), all = at('FrameCompleted') - due;
    if (due > 0 && ui >= 0 && draw >= 0 && all >= 0 && all < 60000 && ui < 60000) out.push({ due, ui, draw, all });
  }
  return out;
}
/** Eight flicks down and up ([size] 1, or .5 on a screen set to half its points), [rounds] times: every frame's parts. */
export async function flicks(pkg, { rounds = 3, size = 1 } = {}) {
  const got = [], y = (v) => Math.round(v * size), step = (a, b) => `input swipe ${y(540)} ${y(a)} ${y(540)} ${y(b)} 350; sleep 0.4; `;   // (180 ms was over before the machine had read the first touch: no movement at all, so a tap, which opened a mix or a song, 26 Dec)
  for (let i = 0; i < rounds; i++) {
    got.push(parts(sh(`dumpsys gfxinfo ${pkg} reset > /dev/null; ` + step(1700, 600).repeat(4) + step(600, 1700).repeat(4) + `dumpsys gfxinfo ${pkg} framestats`, { quiet: true }))); await sleep(400);
  }
  return got;
}
const at = (l, p) => { const s = [...l].sort((a, b) => a - b); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]) : null; };
/** The lines of [flicks]: middle and slowest tenth of each part, a value a round, and how many frames were drawn. */
export function flickLines(name, what, got) {
  const l = []; for (const [part, says] of [['all', 'whole frame'], ['ui', "app's thread"], ['draw', 'drawing']]) for (const [p, w] of [[.5, 'middle'], [.9, '90 of 100 within']]) l.push(line(name, `scroll ${what}, ${says}, ${w}`, got.map((r) => at(r.map((f) => f[part]), p)), 'ms'));
  return [...l, line(name, `scroll ${what}, frames drawn`, got.map((r) => r.length), 'frames')];
}
/** How long a page took to stand there, and its longest frame; null without a frame. */
export function opening(list, within = 1500) {
  if (!list.length) return null;
  const t0 = list[0].due, l = list.filter((f) => f.due - t0 <= within);
  return { ms: Math.round(Math.max(...l.map((f) => f.done)) - t0), longest: Math.round(Math.max(...l.map((f) => f.done - f.due))) };
}
/** ms from [tapS] (the emulator's own clock, /proc/uptime, in seconds) to the song's first sound; null when no line says it plays since then. */
export function sound(tapS, lines) {
  const tap = tapS * 1000;
  for (const l of lines) {
    if (!/state=(?:\w+\()?3\b/.test(l)) continue;
    const pos = Number(/[{ ]position=(\d+)/.exec(l)?.[1] ?? NaN), at = Number(/updated=(\d+)/.exec(l)?.[1] ?? NaN);
    if (at >= tap && at - pos >= tap) return Math.round(at - pos - tap);
  }
  return null;
}
/** MB from `dumpsys meminfo <app>`: all of it, and its parts. */
export function memory(text) {
  const mb = (re) => { const m = re.exec(text); return m ? Math.round(Number(m[1]) / 1024) : null; };
  return { all: mb(/TOTAL PSS:\s+(\d+)/) ?? mb(/^\s*TOTAL\s+(\d+)/m), java: mb(/Java Heap:\s+(\d+)/), native: mb(/Native Heap:\s+(\d+)/), graphics: mb(/Graphics:\s+(\d+)/), code: mb(/^\s*Code:\s+(\d+)/m) };
}
const mid = (a) => { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
/** Every number of this walk, by build: Map build -> what -> { all, unit }. */
export const numbers = new Map();
export const line = (name, what, all, unit) => {
  if (!numbers.has(name)) numbers.set(name, new Map());
  const of = numbers.get(name), had = of.get(what)?.all ?? []; of.set(what, { all: [...had, ...all], unit });
  return `NUMBER ${name} | ${what} | ${mid(all) ?? 'not measured'} ${unit} | ${all.map((x) => x ?? '-').join(' ')}`;
};

/** The limits (1q4): this build beside the release, on one emulator. Over = its middle is a third more than the release's AND all of its readings lie above all of the release's
 *  (a number read once needs half more), so the machine's own ups and downs never fail it. Frames of a scroll are too few there to fail on: shown, no limit. */
export function beside(before, after) {
  const rows = [];
  for (const [what, a] of after) {
    const b = before.get(what), bs = b?.all.filter((x) => x != null) ?? [], as = a.all.filter((x) => x != null); if (!bs.length || !as.length || !(mid(bs) > 0)) continue;
    const once = Math.min(as.length, bs.length) < 2, most = /^scroll /.test(what) ? null : Math.round(mid(bs) * (once ? 1.5 : 1.33));
    rows.push({ what, unit: a.unit, before: mid(bs), after: mid(as), most, over: most != null && mid(as) > most && Math.min(...as) > Math.max(...bs) });
  }
  return rows;
}

const SONG = /^Song \d+$/, seen = (re, lo = 250, hi = 2000) => (dump() ?? []).find((n) => re.test(label(n)) && n.cy > lo && n.cy < hi);
async function there(re, lo, hi, scroll = false, size = 1) {
  // down first, then back up: a page keeps its place, so what is looked for can also stand above (25 Dec: Songs was called missing on both builds)
  for (let i = 0; i < (scroll ? 20 : 6); i++) { const n = seen(re, lo, hi); if (n) return n; if (scroll) sh(`input swipe ${540 * size} ${(i < 8 ? 1600 : 900) * size} ${540 * size} ${(i < 8 ? 900 : 1600) * size} 500`); await sleep(500); }
  throw new Error(`${re} is not there; ${onScreen()}`);
}
const tab = (name, low = 2000) => there(new RegExp(`^${name}$`), low, 9999);

/** All of it for the app as it is open now, with a queue and the song paused. A part that fails is said and the rest goes on; returns how many failed. */
export async function feel(pkg, name, { opens = 3, taps = 3, only = '', say = console.log, shots = '.' } = {}) {
  // a screen that can't be read keeps drawing, or the machine is too busy to answer: which of the two, what is busy, and what stood there
  const busy = (what) => { shot(path.join(shots, `${name}-unread-${what.replace(/\W+/g, '-')}.png`)); const n = frames(sh(`dumpsys gfxinfo ${pkg} reset > /dev/null; sleep 2; dumpsys gfxinfo ${pkg} framestats`, { quiet: true })).length;
    return `; the app drew ${n} frames in 2 s; ${(sh('top -b -n 1 -m 3 -q -o %CPU,ARGS', { quiet: true }) ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)}`; };
  let bad = 0; const part = async (what, f) => { try { await f(); } catch (e) { bad++; say(`FAIL ${name}: ${what}: ${String(e.message).slice(0, 420)}${/could not be read/.test(e.message) ? busy(what) : ''}`); } };
  // what is no longer used is thrown away first (Android's own signal for it): Android does so when it likes, and one build read 57 MB of pictures, the other 256, by the moment alone (25 Dec)
  const tidy = async () => { for (let i = 0; i < 2; i++) { sh(`su 0 kill -10 $(pidof ${pkg})`, { quiet: true }); await sleep(2500); } };
  const mem = async (when, looks = 1) => {
    // the lowest of [looks], a quarter of a minute apart: right after opening or use the pictures of the last pages are still held for a moment, and one look read that moment (182 or 393 MB on the same build, 26 Dec)
    let m = null; for (let i = 0; i < looks; i++) { if (i) await sleep(15000); await tidy(); const x = memory(sh(`dumpsys meminfo ${pkg}`, { quiet: true })); if (!m || (x.all ?? 1e9) < (m.all ?? 1e9)) m = x; }
    say(line(name, `memory ${when}`, [m.all], 'MB') + ` (Java ${m.java}, native ${m.native}, graphics ${m.graphics}, code ${m.code})`); };
  const bar = /\. Open Now Playing/, library = async (low) => { const n = await tab('Library', low); tapNode(n); await sleep(700); tapNode(n); await sleep(900); };   // (the second tap: from a page inside it back to its own first page)
  // --page scroll: scrolling alone, split into the app's own work and the drawing (4l1): with animations on, as a phone has it, and on a quarter of the points. On all of them GitHub's
  // emulator needed 600 to 1000 ms to draw one frame of Home by itself, the readings came back empty and the app was no longer in front (26 Dec): that said nothing about the app
  if (/^scroll/.test(only ?? '')) {
    const list = (re) => async () => { await library(1000); tapNode(await there(re, 125, 1000, true, .5)); };
    // --page scroll-more: the other pages with a list (3y8, 28 Dec)
    const pages = only === 'scroll-more' ? [['Albums', list(/^Albums$/)], ['Artists', list(/^Artists$/)], ['a playlist of 1,500', list(/^Long\b/)], ['Radio', list(/^Stations from your music$/)], ['Settings', async () => tapNode(await tab('Settings', 1000))]] : [['Home', async () => tapNode(await tab('Home', 1000))], ['Songs', async () => { await library(1000); tapNode(await there(/^Songs$/, 125, 1000, true, .5)); }], ['Library', async () => library(1000)]];
    const motion = (on) => sh(['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'].map((k) => `settings put global ${k} ${on}`).join('; '), { quiet: true });
    const front = () => new RegExp(`mCurrentFocus=.*${pkg.replace(/\./g, '\\.')}/`).test(sh('dumpsys window | grep mCurrentFocus', { quiet: true }));
    try {
      motion(1); sh('wm size 540x1200; wm density 210', { quiet: true }); await sleep(5000);
      // why Android ended or froze the app, in its own words: said with every page that fails
      const why = () => [sh('logcat -b events -d | grep -E "am_anr|am_crash|am_kill|am_proc_died|am_low_memory|am_finish_activity|wm_finish_activity"', { quiet: true }).split('\n').filter((l) => l.includes(pkg) || /low_memory/.test(l)).slice(-4).join(' / '),
        sh(`dumpsys activity exit-info ${pkg} | grep -m2 -E "reason=|timestamp="`, { quiet: true }).replace(/\s+/g, ' ').trim()].join(' ; ').slice(0, 300) || 'nothing';
      for (const [what, open] of pages) await part(`scrolling ${what}`, async () => { try {
        sh('cmd statusbar collapse', { quiet: true }); for (let i = 0; i < 3 && (dump() ?? []).some((n) => /^Close Now Playing$|^Back$/.test(label(n))); i++) { key('KEYCODE_BACK'); await sleep(1500); }
        if (!front()) { sh(`am start -W -n ${pkg}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(6000); }
        sh('logcat -b events -c', { quiet: true }); await open(); await sleep(2500);
        const got = await flicks(pkg, { size: .5 }); for (const l of flickLines(name, what, got)) say(l);
        const gone = !front(); if (gone || got.some((r) => !r.length)) throw new Error(`${gone ? 'the app left the screen' : 'a round without a frame'}; ${onScreen()}`);
      } catch (e) { throw new Error(`Android says: ${why()}; ${front() ? 'the app is in front' : 'the app is NOT in front'}; ${e.message}`); }
      });
    } finally { sh('wm size reset; wm density reset', { quiet: true }); motion(0); await sleep(3000); }
    return bad;
  }
  await mem('after opening', 4);   // (read once it said anything from 242 to 753 MB, the released build too: the moment the first pictures come in)

  // each gives what to tap, from the page it stands on; opened again after Back it is only looked for once more, where it stood
  const PAGES = [
    ['Library', async () => { tapNode(await tab('Home')); await sleep(900); return tab('Library'); }],
    ['Songs', async (i) => { if (!i) await library(); return there(/^Songs$/, 250, 2000, true); }],
    ['an album', async (i) => { if (!i) { await library(); tapNode(await there(/^Albums$/, 250, 2000, true)); await sleep(1500); } return there(/Artist \d+ Album \d/, 400, 1800); }],
    ['a playlist of 1,500', async (i) => { if (!i) await library(); return there(/^Long\b/, 250, 2000, true); }],
    ['Radio', async (i) => { if (!i) await library(); return there(/^Stations from your music$/, 250, 2000, true); }],
    ['Search', async () => { await library(); return tab('Search'); }],
    ['Now Playing', async (i) => { if (!i) await library(); const b = await there(bar, 1200, 2400); return { ...b, cx: Math.round(b.x1 + b.w * .35) }; }],
  ];
  // [only]: just this page, for a question about one page; the scrolling, the sound and the memory of the whole app are left out then
  for (const [what, from] of PAGES.filter(([w]) => !only || w === only)) await part(`opening ${what}`, async () => {
    const got = [];
    for (let i = 0; i < opens; i++) {
      const n = await from(i); await sleep(400);
      const o = opening(frames(sh(`dumpsys gfxinfo ${pkg} reset > /dev/null; input tap ${n.cx} ${n.cy}; sleep 1.6; dumpsys gfxinfo ${pkg} framestats`, { quiet: true })));
      got.push(o); if (what !== 'Library' && what !== 'Search') { key('KEYCODE_BACK'); await sleep(700); }
    }
    say(line(name, `open ${what}`, got.map((o) => o?.ms), 'ms')); say(line(name, `open ${what}, longest frame`, got.map((o) => o?.longest), 'ms'));
    if (got.every((o) => !o)) throw new Error('no frame was drawn');
  });

  if (only) return bad;
  await part('scrolling', async () => {
    for (const [what, open] of [['Home', async () => tapNode(await tab('Home'))], ['Songs', async () => { await library(); tapNode(await there(/^Songs$/, 250, 2000, true)); }]]) {
      await open(); await sleep(1500);
      const step = (a, b) => `input swipe 540 ${a} 540 ${b} 180; sleep 0.4; `;
      const g = sh(`dumpsys gfxinfo ${pkg} reset > /dev/null; ` + step(1700, 600).repeat(4) + step(600, 1700).repeat(4) + `dumpsys gfxinfo ${pkg}`, { quiet: true });
      const num = (re) => { const m = re.exec(g); return m ? Number(m[1]) : null; }, all = num(/Total frames rendered: (\d+)/);
      say(line(name, `scroll ${what}, late frames`, [num(/Janky frames: \d+ \(([\d.]+)%\)/)], '%') + ` (of ${all} frames)`);
      for (const p of [50, 90, 99]) say(line(name, `scroll ${what}, ${p} of 100 frames within`, [num(new RegExp(`${p}th percentile: (\\d+)ms`))], 'ms'));
      if (!all) throw new Error(`no frame while ${what} scrolled`);
    }
  });

  // on Songs still: each time other songs, never played, so none of them is on the phone already
  await part('tap to sound', async () => {
    const got = []; let last = '';
    for (let i = 0; i < taps; i++) {
      key('KEYCODE_MEDIA_PAUSE'); sh('input swipe 540 1700 540 600 180; sleep 0.6; input swipe 540 1700 540 600 180; sleep 1.2');
      const n = await there(SONG, 700, 1700);
      const said = sh(`cat /proc/uptime; input tap 500 ${n.cy}; for i in $(seq 24); do sleep 0.25; dumpsys media_session | grep -A 40 'package=${pkg}' | grep -m 1 'PlaybackState {'; done`, { quiet: true }).split('\n');
      got.push(sound(Number(said[0].split(' ')[0]), said.slice(1))); last = `tapped ${label(n)} at ${said[0].split(' ')[0]} s, ${said.length} answers, the player says: ${said.at(-1).trim().slice(0, 90)}`;
      if (got.at(-1) == null) last += `; ${noSong()}`;
    }
    key('KEYCODE_MEDIA_PAUSE'); say(line(name, 'tap to sound', got, 'ms'));
    if (got.every((x) => x == null)) throw new Error(`no song was heard to start; ${last}`);
  });
  await mem('after use', 4); return bad;
}
