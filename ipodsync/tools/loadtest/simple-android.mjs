// Now Playing's Simple view on a real screen (5b3): on a phone it is one page under one finger. From the song to the last button every pull moves the page, wherever it starts
// (on Up next, the words, the graphs), nothing reaches past a side, "Show all lyrics" opens the words, and the switch goes back to Full.
// At the phone's own size, on the smallest phone with the biggest text, on a phone on its side (the song beside the page), and in a wide window and on a tablet, where the song, Up next and the parts stand in sight together. Prints PASS/FAIL lines and keeps a picture of each screen.
//   node squad/test/check.mjs --walk "simple-android.mjs"        --sizes phone,smallest-big-text,side,wide,tablet   only those
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, label, tapNode, drag, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
import { sideways } from './sizes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8307)), SHOTS = arg('shots', 'C:/wt/android-shots/simple'), PKG = 'app.flacie', SIZES = arg('sizes', 'phone,smallest-big-text,side,wide,tablet').split(',');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30', '--colours', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true });
const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`); await fetch(`${MOCK}/__lyrics?on=1&many=1`);

const results = [], words = (u) => (u || []).map(label).filter(Boolean).slice(0, 40).join(' | ');
const snap = (n) => shot(path.join(SHOTS, n + '.png'));
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) snap(`failed-${results.length}`); return !!ok; };
const done = () => { reset(); const f = results.filter((r) => !r).length; console.log(`simple: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

/** The screen, read while nothing plays: a moving screen is never still, and uiautomator gives nothing. */
const pause = async () => { if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };
// the full player by its own buttons: on a tablet it has Up next beside the song, with the same save button as Simple, and the switch does not tell uiautomator which word is picked
const isFull = (u) => !!node(u, /^Visualisers$/) && !node(u, /^(Graphs|Play it)$/);
const read = async () => { await pause(); for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(900); } return dump() || []; };
const node = (u, re) => u.find((x) => re.test(label(x)));
let W = 1080, H = 2400;
const measure = () => { const s = sh('wm size', { quiet: true }), m = /Override size: (\d+)x(\d+)/.exec(s) || /Physical size: (\d+)x(\d+)/.exec(s); W = Number(m[1]); H = Number(m[2]); };
const barNext = (u) => u.filter((x) => label(x) === 'Next' && x.cy > H * .6).sort((a, b) => b.cy - a.cy)[0];
/** FLACie closed whole before the screen or the text size changes. */
const setScreen = async (size, density, font) => {
  await pause(); sh(`am force-stop ${PKG}`); await sleep(600); reset();
  if (size) { sh(`wm size ${size}`); sh(`wm density ${density}`); }
  sh(`settings put system font_scale ${font}`); await sleep(4000); measure();
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(3000);
};
async function playSomething() {
  let u = await read(); if (barNext(u)) return true;
  // the Library's songs shuffled: what Home shows in its middle is dealt, and a short mix leaves Up next without its Show all (2 Jan)
  { const nav = (v, n) => v.filter((x) => label(x) === n && x.cy > H * .8).pop(), lib = nav(u, 'Library'); if (lib) { tapNode(lib); await sleep(2500); u = await read(); }
    for (let i = 0; i < 8 && !node(u, /^Songs$/); i++) { drag(W / 2, H * .7, W / 2, H * .4); await sleep(900); u = await read(); }
    const songs = node(u, /^Songs$/); if (songs) { tapNode(songs); await sleep(3000); u = await read(); } }
  for (let i = 0; i < 8; i++) {
    // (Shuffle of Home's picked list, forty songs: its Play is an endless station with six songs ahead, and Up next then has no Show all, 1 Jan)
    const p = u.find((x) => label(x) === 'Shuffle' && x.cy > H * .1 && x.cy < H * .85) ?? (i > 2 && u.find((x) => /^Play /.test(label(x)) && x.cy > H * .1 && x.cy < H * .8));
    if (p) { tapNode(p); for (let k = 0; k < 40 && mediaSession().state !== 3; k++) await sleep(300); if (mediaSession().state === 3) break; }
    drag(W / 2, H * .65, W / 2, H * .4); await sleep(1000); u = await read();
  }
  await sleep(1500); return !!barNext(await read());
}
async function openPlayer() {
  for (let i = 0; i < 4; i++) {
    const u = await read(); if (node(u, /^Close Now Playing$/)) return u;
    const ok = node(u, /^OK$/), cover = node(u, /Open Now Playing/), next = barNext(u);
    if (ok) tapNode(ok); else if (cover) sh(`input tap ${Math.round(cover.x1 + Math.min(cover.w, cover.h) / 2)} ${cover.cy}`); else if (next) sh(`input tap ${Math.round(W * .3)} ${next.cy}`);
    await sleep(2500);
  }
  return null;
}
/** How far the page went up between two readings: by what stands once in both (the bar on top stays where it is). Nothing in common = a whole screen. */
function moved(a, b) {
  const once = (u) => { const m = new Map(); for (const x of u) { const l = label(x); if (l) m.set(l, m.has(l) ? null : x); } return m; };
  const was = once(a), is = once(b), by = [];
  for (const [l, x] of was) { const y = is.get(l); if (x && y && !/^(Close Now Playing|Simple view|Full view|Simple|Full)$/.test(l) && !/DJ/.test(l)) by.push(x.y1 - y.y1); }
  by.sort((p, q) => p - q); return by.length ? by[by.length >> 1] : Infinity;
}

/** The song's buttons that do not stand whole on the screen, with what is left of each (2 Jan: a sliver at the screen's edge counted as seen). */
function cutButtons(u) {
  const d = sh('wm density', { quiet: true }), dp = Number((/Override density: (\d+)/.exec(d) || /Physical density: (\d+)/.exec(d) || [0, 420])[1]) / 160;
  return ['Previous', 'Next', 'More options'].filter((n) => !u.some((x) => label(x) === n && x.y1 >= 0 && x.y2 <= H && x.y2 - x.y1 >= 40 * dp - 2))
    .map((n) => { const x = u.find((v) => label(v) === n); return `${n} ${x ? `${x.y1}-${x.y2} of ${H}` : 'not there'}`; });
}
async function onePage(size) {
  // (a phone on its side: the song stands at the left, the page is the right half)
  const side = size === 'side', X = side ? W * .75 : W / 2, page = (v) => side ? v.filter((x) => x.cx > W / 2) : v;
  let u = await read(); snap(`${size}-1-top`);
  let need = cutButtons(u);
  if (side && need.length) {
    console.log(`  side, as it opens: ${need.join(', ')}`);
    drag(W * .25, H * .7, W * .25, H * .3); await sleep(1100); u = await read(); snap(`${size}-1-song-up`); need = cutButtons(u).filter((n) => !/^More options/.test(n));
    check(`${size}: a finger on the song brings its buttons whole`, !need.length, need.join(', '));
  } else check(`${size}: the song's buttons are in sight as it opens`, !need.length, need.join(', '));
  const seen = new Set(), past = new Set(), stuck = [], want = [/^Show all \d+ songs/, /^Lyrics$/, /^Show all lyrics$/, /^Bit rate/, /^Sound$/, /^Settings$/, /^Retro$/];
  const look = (v) => { v.forEach((x) => seen.add(label(x))); sideways(v, W).forEach((x) => past.add(x)); }, got = (re) => [...seen].some((l) => re.test(l));
  look(u); let opened = false, pulls = 0, end = false;
  // the first pull starts on the song's own line: it is the page's too, and the song stays where it was (1 Jan: it jumped to its middle and the page stood still)
  const line = u.find((x) => label(x) === 'Seek'), clock = (v) => v.map(label).find((l) => /^\d+:\d\d$/.test(l)), secs = (c) => { const [m, s] = (c ?? '0:00').split(':'); return m * 60 + +s; };
  if (check(`${size}: the song's line is in sight`, !!line) && !side) { const was = clock(u); drag(W / 2, line.cy, W / 2, line.cy - H * .12); await sleep(1100); const v = await read(), by = moved(u, v), is = v.find((x) => label(x) === 'Seek') ? clock(v) : was;
    check(`${size}: a finger up from the song's line moves the page, not the song`, by > H * .04 && Math.abs(secs(is) - secs(was)) < 5, `${by} px, ${was} to ${is}`); u = v; look(u); }
  for (; pulls < 110 && !end; pulls++) {
    const l = !opened && u.find((x) => /^Show all lyrics$/.test(label(x)) && x.y1 > H * .15 && x.y2 < H * .9);
    if (l) { opened = true; snap(`${size}-2-lyrics`); tapNode(l); await sleep(1200); const v = await read(); snap(`${size}-3-all-lyrics`);
      // (the page stays where it was: the words that were hidden stand where the button stood)
      check(`${size}: Show all lyrics opens them in the page`, !v.some((x) => /^Show all lyrics$/.test(label(x)) && Math.abs(x.y1 - l.y1) < 8), words(v)); u = v; look(u); }
    drag(X, H * .72, X, H * .36); await sleep(1100); let v = await read(), by = moved(page(u), page(v));
    if (by < H * .1) { const t = v; drag(X, H * .72, X, H * .36); await sleep(1100); v = await read(); by = moved(page(t), page(v));   // (one finger now and then does nothing on a slow emulator)
      if (by < H * .1) { end = true; if (!got(/^Retro$/) && !v.some((x) => label(x) === 'Retro')) stuck.push(words(v).slice(0, 160)); } }
    u = v; look(u); if (/^(Graphs|Sound)$/.test([...u].map(label).find((x) => /^(Graphs|Sound)$/.test(x)) ?? '')) snap(`${size}-4-parts-${pulls}`);
  }
  snap(`${size}-5-end`);
  check(`${size}: one finger carries the page from the song to its end`, end && !stuck.length, stuck.join(' / ') || `${pulls} pulls`);
  const not = want.filter((re) => !got(re)); check(`${size}: every part came by`, !not.length, not.join(' '));
  check(`${size}: nothing reaches past a side`, !past.size, [...past].slice(0, 5).join(' | '));
  const last = u.filter((x) => /^(Settings|Retro)$/.test(label(x))); check(`${size}: the last buttons stand whole on the screen`, last.length > 0 && last.every((x) => x.y2 <= H && x.h > 0), words(last));
}
async function together(size) {
  const u = await read(); snap(`${size}-1-top`);
  const need = cutButtons(u); check(`${size}: the song's buttons are whole`, !need.length, need.join(', '));
  const not = [/^Previous$/, /^Next$/, /^Lyrics$/, /^Save the queue as a playlist$/].filter((re) => !node(u, re));
  check(`${size}: the song, Up next and the parts are in sight together`, !not.length, not.join(' ')); const past = sideways(u, W);
  check(`${size}: nothing reaches past a side`, !past.length, past.slice(0, 5).join(' | '));
}

requireEmulator(); await requireMock(MOCK); reset(); measure();
process.on('exit', reset);   // (the screen and the text size are put back whatever happens)
process.on('uncaughtException', (e) => { check('the walk ran to its end', false, e?.message || String(e)); done(); });
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); measure(); await welcomeAway();
if (!check('a song plays', await playSomething(), words(dump()))) done();
const ALL = { phone: [null, 0, 1], 'smallest-big-text': ['720x1280', 360, 2], side: ['2400x1080', 420, 1], wide: ['2560x1600', 320, 1], tablet: ['1600x2560', 320, 1] };
let first = true;
for (const size of SIZES) {
  if (size !== 'phone') await setScreen(...ALL[size]);
  if (!barNext(await read()) && !await playSomething()) { check(`${size}: the player's bar is there`, false, words(dump())); continue; }
  let u = await openPlayer(); if (!check(`${size}: Now Playing opens`, !!u, u ? '' : words(dump()))) continue;
  const to = node(u, /^Simple view$/), on = node(u, /^Save the queue as a playlist$/);
  if (first) { if (!check(`${size}: the switch is on the full player`, !!to)) continue; tapNode(to); await sleep(2000); first = false; }
  else check(`${size}: Simple is kept after a new start`, !!on || !!node(u, /^Full view$/), words(u));
  if (size === 'tablet' || size === 'wide') await together(size); else await onePage(size);
  const full = node(await read(), /^Full view$/);
  if (check(`${size}: the way back to Full is in sight, also at the page's end`, !!full) && size === SIZES.at(-1)) { tapNode(full); await sleep(2000); u = await read(); check(`${size}: Full is back`, isFull(u), words(u)); }
}
done();
