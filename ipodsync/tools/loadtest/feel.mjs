// What the phone app feels like once it is open (24 Dec, 4i2), for cold-start.mjs --feel: how long a page takes to open, late frames while a list scrolls, a tap on
// a song to its sound, and memory. One line per number, "NUMBER <build> | <what> | <middle> <unit> | <all of them>", so two builds lie side by side.
//   A page: from the first frame after the tap to the last new one in the second after it (the phone's animations are off, so the last one is the page with its covers).
//   A song: Android's own media session says where the song is and when that was, so the moment it began is known to a few ms however slowly it is asked.
import { sh, sleep, dump, label, tapAt, tapNode, key, onScreen, noSong } from './adbui.mjs';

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
async function there(re, lo, hi, scroll = false) {
  // down first, then back up: a page keeps its place, so what is looked for can also stand above (25 Dec: Songs was called missing on both builds)
  for (let i = 0; i < (scroll ? 20 : 6); i++) { const n = seen(re, lo, hi); if (n) return n; if (scroll) sh(i < 8 ? 'input swipe 540 1600 540 900 500' : 'input swipe 540 900 540 1600 500'); await sleep(500); }
  throw new Error(`${re} is not there; ${onScreen()}`);
}
const tab = (name) => there(new RegExp(`^${name}$`), 2000, 9999);

/** All of it for the app as it is open now, with a queue and the song paused. A part that fails is said and the rest goes on; returns how many failed. */
export async function feel(pkg, name, { opens = 3, taps = 3, only = '', say = console.log } = {}) {
  let bad = 0; const part = async (what, f) => { try { await f(); } catch (e) { bad++; say(`FAIL ${name}: ${what}: ${String(e.message).slice(0, 420)}`); } };
  // what is no longer used is thrown away first (Android's own signal for it): Android does so when it likes, and one build read 57 MB of pictures, the other 256, by the moment alone (25 Dec)
  const tidy = async () => { for (let i = 0; i < 2; i++) { sh(`su 0 kill -10 $(pidof ${pkg})`, { quiet: true }); await sleep(2500); } };
  const mem = async (when, looks = 1) => {
    // the lowest of [looks], a quarter of a minute apart: right after opening or use the pictures of the last pages are still held for a moment, and one look read that moment (182 or 393 MB on the same build, 26 Dec)
    let m = null; for (let i = 0; i < looks; i++) { if (i) await sleep(15000); await tidy(); const x = memory(sh(`dumpsys meminfo ${pkg}`, { quiet: true })); if (!m || (x.all ?? 1e9) < (m.all ?? 1e9)) m = x; }
    say(line(name, `memory ${when}`, [m.all], 'MB') + ` (Java ${m.java}, native ${m.native}, graphics ${m.graphics}, code ${m.code})`); };
  const bar = /\. Open Now Playing/, library = async () => { const n = await tab('Library'); tapNode(n); await sleep(700); tapNode(n); await sleep(900); };   // (the second tap: from a page inside it back to its own first page)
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
