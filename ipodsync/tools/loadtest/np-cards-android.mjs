// Now Playing's cards on the phone (25 Dec), at its own size, the smallest one (usual and biggest text) and a tablet, upright and lying. Prints PASS/FAIL lines.
//   4j4  the big cover breathes while a song plays and rests while paused or switched off (pictures compared); no cover on a graph page
//   1n7  the lyrics use the whole card: the first line within a tenth of its height, lines seen down to 84 %, faded out at both edges
//   1n8  no hard band behind the status bar or the gesture bar, on Lyrics and with a graph
//   4d2  Jellyfin's mark beside the quality, and no source word
//   node squad/test/check.mjs --walk "np-cards-android.mjs"      (all five sizes; --sizes phone,tablet for some, as walks-for.mjs runs it in two parts)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, label, find, tapNode, drag, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const ONLY = arg('sizes', '').split(',').filter(Boolean);
const PORT = Number(arg('port', 8397)), SHOTS = arg('shots', 'C:/wt/android-shots/np-cards'), PKG = 'app.flacie';
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// the pretend Jellyfin in its own process: this one stands still while it reads the screen
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--colours', '--wavsec', '600', '--loud', '1'], { stdio: 'ignore', windowsHide: true });

const results = [];
const snap = (n) => shot(path.join(SHOTS, n + '.png'));
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) snap(`failed-${results.length}`); };
const words = (u) => (u || []).map(label).filter(Boolean).slice(0, 40).join(' | ');

// ---- the screen and the phone's settings, put back whatever happens ----
let animWas = '';
const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0', ...(animWas ? [`settings put global animator_duration_scale ${animWas}`] : [])]) sh(c, { quiet: true }); };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
const done = () => { const f = results.filter((r) => !r).length; console.log(`np-cards: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
let W = 1080, H = 2400, DP = 2.625;
const measure = () => { const s = sh('wm size', { quiet: true }), d = sh('wm density', { quiet: true });
  const m = /Override size: (\d+)x(\d+)/.exec(s) || /Physical size: (\d+)x(\d+)/.exec(s), dd = /Override density: (\d+)/.exec(d) || /Physical density: (\d+)/.exec(d);
  W = Number(m[1]); H = Number(m[2]); DP = Number(dd[1]) / 160; };
const launch = async () => { sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(4000); };
/** The phone's animations on or off; the app reads it as it comes on screen. Off while the screen is read: a moving screen can't be. */
const animations = async (on) => { sh(`settings put global animator_duration_scale ${on ? 1 : 0}`); key('KEYCODE_HOME'); await sleep(1200); await launch(); };

const pause = async () => { for (let i = 0; i < 4 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };
const read = async () => { await pause(); for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(900); } return dump() || []; };

// ---- Now Playing's parts ----
/** The big cover: the largest square thing named Play or Pause (the play button is wider than it is tall, or small). */
const bigCover = (u) => u.filter((x) => /^(Play|Pause)$/.test(label(x)) && x.w >= 90 * DP && Math.abs(x.w / x.h - 1) < .04).sort((a, b) => b.w - a.w)[0];
const isNp = (u) => u.some((x) => /^(Close Now Playing|Collapse|Close player|Add to liked songs|Remove from liked songs|Playing from Jellyfin|Seek|Back to the cover)/.test(label(x)));
async function openNowPlaying() {
  let u = await read(); if (isNp(u)) return u;
  const bar = u.find((x) => /Open Now Playing/.test(label(x))), next = u.filter((x) => label(x) === 'Next' && x.cy > H * .6).sort((a, b) => b.cy - a.cy)[0];
  if (bar) sh(`input tap ${Math.round(bar.x1 + bar.w * .1)} ${bar.cy}`); else if (next) sh(`input tap ${Math.round(W * .3)} ${next.cy}`); else return u;
  await sleep(2500); u = await read(); const ok = u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(800); u = await read(); }
  return u;
}
/** The page with the big cover on it (a tablet comes back to the page it was left on; an open graph goes to the wall first). */
async function coverPage() {
  let u = await openNowPlaying();
  for (let i = 0; i < 3 && !bigCover(u); i++) { key('KEYCODE_BACK'); await sleep(1500); u = await openNowPlaying(); }
  return u;
}
/** Lyrics or Visualisers, by the button for it (under More where there is no row of them). */
async function page(re) {
  let u = await openNowPlaying();
  const button = (v) => v.filter((x) => re.test(label(x))).sort((a, b) => b.cy - a.cy)[0];
  if (!button(u)) { const more = find(u, /^More options$/); if (more) { tapNode(more); await sleep(1500); let o = null; for (let k = 0; k < 12 && !(o = find(await read(), /^Player options/)); k++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(1000); }   /* the biggest letters: below what the sheet shows at first; the finger starts above the row that stands still at the sheet's foot (27 Dec) */ if (o) { tapNode(o); await sleep(1500); } u = await read(); } }
  // with the biggest letters the button stands further down in More
  for (let i = 0; i < 6 && !button(u) && find(u, /^Close$/); i++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(1200); u = await read(); }
  const b = button(u); if (!b) return null;
  tapNode(b); await sleep(2500); return read();
}

// ---- the screen's own pixels ----
function screen() {
  const b = adb(['exec-out', 'screencap'], { buffer: true, timeout: 30000 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4, px = (x, y) => at + (y * w + x) * 4;
  return { w, h,
    /** A row's colour over [x0, x1). */
    row(y, x0 = 2, x1 = 14) { const t = [0, 0, 0]; for (let x = x0; x < x1; x++) for (let i = 0; i < 3; i++) t[i] += b[px(x, y) + i] / (x1 - x0); return t; },
    /** How far a row's brightest pixel stands above its darkest: words on a plain ground. */
    ink(y, x0, x1) { let lo = 999, hi = 0; for (let x = x0; x < x1; x += 2) { const o = px(x, y), v = (b[o] + b[o + 1] + b[o + 2]) / 3; lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; },
    /** The pixels of a node, short of its edges by 5 %. */
    inside(n) { const out = [], m = n.w * .05; for (let y = Math.round(n.y1 + m); y < n.y2 - m; y++) for (let x = Math.round(n.x1 + m); x < n.x2 - m; x++) { const o = px(x, y); out.push(b[o], b[o + 1], b[o + 2]); } return out; } };
}
const inset = (type) => { const m = new RegExp(`type=${type}[^\\n]*?frame=\\[\\d+,(\\d+)\\]\\[\\d+,(\\d+)\\]`).exec(sh('dumpsys window', { quiet: true })); return m ? Number(m[2]) - Number(m[1]) : 0; };
/** 1n8: the largest step between two neighbouring rows round each bar: a glow or a fade goes by one or two at a time, a band by all of it at once. */
function bands(name) {
  const s = screen(), up = inset('statusBars') || Math.round(24 * DP), bar = inset('navigationBars'), down = bar || Math.round(24 * DP);   // (a tablet has Android's own row of apps down there, higher than a gesture bar and not FLACie's: read down to it)
  const side = bar > 32 * DP ? Math.round(30 * DP) : 2;   // (and Android rounds the screen's corners above that row of apps, in its own white)
  const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
  for (const [where, from, to] of [['status bar', Math.max(2, up - 40), up + 60], ['gesture bar', s.h - down - 60, bar > 32 * DP ? s.h - bar - 3 : s.h - 3]]) {
    let most = 0, at = 0; for (let y = from; y < to; y++) { const x = where === 'gesture bar' ? side : 2, d = far(s.row(y, x, x + 12), s.row(y + 1, x, x + 12)); if (d > most) { most = d; at = y; } }
    check(`${name}, 1n8: no hard band at the ${where}`, most <= 8, `largest step ${most.toFixed(1)} of 255, at ${at} of ${s.h}`);
  }
}

// ---- 4j4: the breathing ----
/** The most of [cover]'s pixels that differ from the first of six pictures, as a share. */
async function moved(cover) {
  const first = screen().inside(cover); let most = 0;
  for (let k = 1; k < 6; k++) {
    await sleep(150 * k);
    const now = screen().inside(cover); let n = 0;
    for (let i = 0; i < now.length; i += 3) if (Math.max(Math.abs(now[i] - first[i]), Math.abs(now[i + 1] - first[i + 1]), Math.abs(now[i + 2] - first[i + 2])) > 24) n++;
    most = Math.max(most, n / (now.length / 3));
  }
  return most;
}
const pc = (v) => `${(v * 100).toFixed(2)} % of the cover's pixels`;
async function breathing(size, on) {
  const cover = bigCover(await coverPage()); if (!cover) { check(`${size}, 4j4: the big cover is there`, false, words(dump())); return; }
  await animations(true);
  if (on) { const still = await moved(cover); check(`${size}, 4j4: paused, the cover rests`, still < .0005, pc(still)); }
  key('KEYCODE_MEDIA_PLAY'); await sleep(3000);
  check(`${size}, 4j4: the song plays`, mediaSession().state === 3);
  // (a breath is 3.6 s and barely moves in a quiet part: looked at up to three times while it should breathe, once when it should not)
  let m = await moved(cover); for (let k = 0; on && k < 2 && m <= .002; k++) { console.log(`  look ${k + 1}: ${pc(m)}, playing ${mediaSession().state === 3}`); await sleep(1300); m = await moved(cover); }
  snap(`${size}-cover-${on ? 'on' : 'off'}`);
  if (on) check(`${size}, 4j4: playing, the cover breathes, softly`, m > .002 && m < .2, pc(m));
  else check(`${size}, 4j4: switched off, the cover stands still while the song plays`, m < .0005, pc(m));
  await pause(); await animations(false);
}

// ---- 4d2: the mark ----
async function mark(size, must) {
  const u = await coverPage(); snap(`${size}-np`);
  check(`${size}, 4d2: no source word on Now Playing`, !u.some((x) => /^Jellyfin$/i.test(label(x))), words(u));
  const m = u.find((x) => label(x) === 'Playing from Jellyfin');
  if (!m) { if (must) check(`${size}, 4d2: Jellyfin's mark is on Now Playing`, false, words(u)); else console.log(`SKIP ${size}, 4d2: this small screen shows no quality row, so no mark`); return; }
  const q = u.find((x) => /^(FLAC|HI-RES|ALAC|WAV|MP3|AAC|OGG|OPUS)\b/i.test(label(x)) && Math.abs(x.cy - m.cy) < 24 * DP);
  check(`${size}, 4d2: the mark stands right before the quality, in one label (4u6)`, !!q && m.x2 <= q.x1 + 2 && q.x2 <= W, q ? `quality from ${q.x1}, mark ${m.x1}-${m.x2}` : words(u));
}

// ---- 1n7: the lyrics ----
const isLine = (x) => /(city lights|heartbeat|almost home|night begin|good as this|never let it go).* \d+$/i.test(label(x));
const listOf = (u) => { const l = u.find(isLine); return l && u.filter((x) => x.scrollable && x.y1 <= l.y1 + 2 && x.y2 >= l.y1).sort((a, b) => a.h - b.h)[0]; };
/** A song whose words have not been asked for, from its start: what the pretend Jellyfin now answers is what it gets. */
async function freshSong() { await coverPage(); for (let i = 0; i < 4; i++) { key('KEYCODE_MEDIA_NEXT'); await sleep(900); } await pause(); await sleep(1500); }
async function lyrics(size, wide) {
  // timed words: where the first line starts
  await fetch(`${MOCK}/__lyrics?on=1&many=1`); await freshSong();
  let u = await page(/^Lyrics$/);
  if (u && !u.some(isLine)) u = await waitUi((v) => v.some(isLine), 20000, 700);
  // the list to its very top: it may have followed the sung line down (never dragged further once there, which would pull the player closed)
  const topLine = (v) => v?.filter(isLine).sort((a, b) => a.cy - b.cy)[0];
  for (let i = 0; i < 5 && u && listOf(u); i++) {
    const l = listOf(u), f = topLine(u); if (/ 1$/.test(label(f)) && f.y1 > l.y1 + 2) break;
    drag(l.cx, l.y1 + l.h * .3, l.cx, l.y1 + l.h * .8); await sleep(1500); u = await read();
  }
  const box = u && listOf(u), first = topLine(u);
  if (!box) { check(`${size}, 1n7: the lyrics show`, false, words(u ?? dump())); return; }
  snap(`${size}-lyrics-top`); bands(`${size}, Lyrics`);
  const top = (first.y1 - box.y1) / box.h;
  check(`${size}, 1n7: the first line stands within a tenth of the card`, / 1$/.test(label(first)) && top >= 0 && top <= .1, `${label(first)} at ${(top * 100).toFixed(1)} % of ${box.h} px`);
  // words without times are all as bright, so what the edges do to them can be read from the pixels (timed ones are dim away from the sung line)
  await fetch(`${MOCK}/__lyrics?on=1&many=1&plain=1`); await freshSong();
  u = await page(/^Lyrics$/);
  if (u && !u.some(isLine)) u = await waitUi((v) => v.some(isLine), 20000, 700);
  const list = u && listOf(u); if (!list) { check(`${size}, 1n7: the words without times show`, false, words(u ?? dump())); return; }
  const x0 = list.x1 + 10, x1 = list.x2 - 10, seen = { head: 0, end: 0, mid: 0, low: 0 };
  for (let k = 0; k < 3; k++) {
    drag(list.cx, list.y1 + list.h * .7, list.cx, list.y1 + list.h * (.45 - .03 * k)); await sleep(1500);
    const s = screen(), most = (a, b) => { let m = 0; for (let y = Math.round(list.y1 + list.h * a); y < list.y1 + list.h * b; y++) m = Math.max(m, s.ink(y, x0, x1)); return Math.round(m); };
    for (const [n, a, b] of [['head', 0, .012], ['end', .988, 1], ['mid', .25, .65], ['low', .68, .84]]) seen[n] = Math.max(seen[n], most(a, b));
  }
  snap(`${size}-lyrics-middle`);
  check(`${size}, 1n7: nothing is sliced at the top or the bottom: the lines fade out there`, seen.mid >= 80 && seen.head <= seen.mid * .5 && seen.end <= seen.mid * .5, `ink ${seen.head} at the top, ${seen.mid} in the middle, ${seen.end} at the bottom`);
  check(`${size}, 1n7: lines are still seen down to 84 % of the card`, seen.low >= seen.mid * .4, `ink ${seen.low} against ${seen.mid}`);
  if (!wide) { key('KEYCODE_BACK'); await sleep(1500); }
}

// ---- 4j4 and 1n8: the graphs ----
const GRAPHS = /^(Ribbons|Round bars|Landscape|Drops|Spectrum|Visualizer|Spectrogram|Loudness|Circle|Waveform|Orbit|Skyline|Dust|Bars|Aura|Stereo|Mono)$/;
const isSwitch = (x) => /^Breathing cover, (on|off)\b/.test(label(x));
const graphNode = (u) => u.find((x) => /Tap for all the graphs/.test(x.desc || label(x)));
const onWall = (u) => u.filter((x) => GRAPHS.test(label(x)) || isSwitch(x) || /^Bit rate, /.test(label(x)));
/** A finger inside the wall, from its lowest thing up (or from its highest down; never from the screen's top edge, which pulls the phone's own notifications over the app). */
const wallDrag = async (u, down = false) => {
  const t = onWall(u); if (!t.length) return false;
  const foot = u.find((x) => label(x) === 'Back to the cover'), x = t[0].cx, low = Math.min(Math.max(...t.map((n) => n.cy)), (foot?.y1 ?? H) - 14 * DP), high = Math.max(100 * DP, Math.min(...t.map((n) => n.cy))), far = Math.max(low - high, 90 * DP);
  if (down) drag(x, high, x, Math.min(H - 60 * DP, high + far)); else drag(x, low, x, Math.max(60 * DP, low - far));
  await sleep(1100); return true;
};
/** Drags the wall until [want] is on it; gives the screen it is on, or null. */
async function onTheWall(u, want, down = false) {
  for (let i = 0; i < 24; i++) { if (u.some(want)) return u; if (!await wallDrag(u, down)) return null; u = await read(); }
  return null;
}
/** The wall of graphs, from wherever Now Playing is (on a phone the lit button would go back to the cover, so it is not pressed twice). */
async function wall() {
  let u = await openNowPlaying();
  const back = async () => { for (let i = 0; i < 3 && graphNode(u); i++) { key('KEYCODE_BACK'); await sleep(1500); u = await read(); } };
  await back(); if (u.some((x) => GRAPHS.test(label(x)) || isSwitch(x))) return u;
  u = await page(/^(Visuals|Visualisers)$/); if (!u) return null;
  await back(); return u;
}
/** Nothing of the cover is in, behind or above the graphs: beside them on a lying tablet, else only the song's small line under them. */
function noCover(name, u, graphs, wide) {
  const size0 = name;   // (a tablet held upright has the two halves too: the big cover beside the graph, 4j2)
  const big = bigCover(u), small = u.filter((x) => label(x) === 'Back to the cover' && x.w > 30 * DP && x.h > 30 * DP && Math.abs(x.w / x.h - 1) < .04);
  const over = (a) => graphs.some((g) => a.x1 < g.x2 && g.x1 < a.x2 && a.y1 < g.y2 && g.y1 < a.y2);
  const under = Math.max(...graphs.map((g) => g.y2));
  const ok = wide || size0.startsWith('tablet') ? !big || !over(big) : !big && small.every((s) => s.w <= 60 * DP && s.y1 >= under - 2);
  check(`${name}, 4j4: no cover in or above the graphs`, graphs.length > 0 && ok, `cover ${big ? `${big.w} px at ${big.x1},${big.y1}` : 'none'}, ${small.map((s) => `small one ${s.w} px at y ${s.y1}`).join(', ') || 'no small one'}, graphs end at ${under}`);
}
async function graphs(size, wide) {
  let u = await wall();
  if (!u || !u.some((x) => GRAPHS.test(label(x)))) { check(`${size}, 4j4: the visualisers open on their wall`, false, words(u ?? dump())); return; }
  u = await onTheWall(u, (x) => label(x) === 'Ribbons', true) ?? u;
  snap(`${size}-wall`); noCover(`${size}, the wall`, u, u.filter((x) => GRAPHS.test(label(x))), wide);
  for (const name of ['Ribbons', 'Aura']) {
    u = await onTheWall(await wall() ?? [], (x) => label(x) === name, name === 'Ribbons');
    for (let i = 0; u && W < 800 && i < 4; i++) {   // (a low screen shows two rows, and a tile at the wall's edge is under the song's line: the finger brings this one to the wall's middle)
      const t = onWall(u).find((x) => label(x) === name), foot = u.find((x) => label(x) === 'Back to the cover'), aim = 74 * DP + ((foot?.y1 ?? H * .5) - 74 * DP) / 2; if (!t || Math.abs(t.cy - aim) < 40 * DP) break;
      const by = Math.max(-130 * DP, Math.min(130 * DP, aim - t.cy)), from = Math.max(100 * DP, aim - by / 2); sh(`input swipe ${Math.round(W / 2)} ${Math.round(from)} ${Math.round(W / 2)} ${Math.round(from + by)} 1200`); await sleep(900); u = await read();
    }
    const tile = u?.find((x) => label(x) === name); if (!tile) { check(`${size}: ${name} is on the wall`, false, words(dump())); continue; }
    tapNode(tile); await sleep(2000);
    u = await read(); const g = graphNode(u);
    check(`${size}, 4j4: ${name} opens and takes the room to the top of the page`, !!g && g.y1 < H * .3, g ? `from y ${g.y1} of ${H}` : words(u));
    if (!g) continue;
    noCover(`${size}, ${name}`, u, [g], wide);
    key('KEYCODE_MEDIA_PLAY'); await sleep(3000); snap(`${size}-graph-${name.toLowerCase()}`); bands(`${size}, ${name} playing`); await pause();
  }
  for (let i = 0; i < 2; i++) { u = await read(); if (bigCover(u) && !graphNode(u)) break; key('KEYCODE_BACK'); await sleep(1500); }
}
/** The switch at the wall's end: says what it is at first, and is pressed. */
async function flip(want) {
  let u = await wall(); u = u && await onTheWall(u, isSwitch);
  const s = u?.find(isSwitch); if (!s) { check('4j4: the switch is at the wall\'s end', false, words(dump())); return; }
  check(`4j4: the switch is ${want ? 'off before it is switched on again' : 'on by default'}`, label(s).startsWith(`Breathing cover, ${want ? 'off' : 'on'}.`), label(s));
  tapNode(s); await sleep(1200); const now = (await read()).find(isSwitch);
  check(`4j4: the switch goes ${want ? 'on' : 'off'}`, !!now && label(now).startsWith(`Breathing cover, ${want ? 'on' : 'off'}.`), now ? label(now) : 'not there');
}

process.on('uncaughtException', (e) => { check('the walk ran to its end', false, e?.message || String(e)); done(); });
requireEmulator();
process.on('exit', () => { try { reset(); } catch { } });   // (only once it is known to be an emulator)
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
reset(); animWas = sh('settings get global animator_duration_scale', { quiet: true }).trim(); if (!/^[\d.]+$/.test(animWas)) animWas = '1';
sh('settings put global animator_duration_scale 0'); measure();
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); measure(); await welcomeAway();
{ // a song from the list of all of them: the queue is long enough for every fresh song below
  const tab = (await read()).filter((x) => label(x) === 'Library').sort((a, b) => b.cy - a.cy)[0]; if (tab) tapNode(tab); await sleep(1500); await openSongs();
  const row = (await waitUi((u) => u.some((x) => /^Song \d+$/.test(label(x))), 40000, 1000))?.filter((x) => /^Song \d+$/.test(label(x)))[1];
  if (row) tapNode(row); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(250);
  check('a song plays', mediaSession().state === 3, words(dump())); if (!results.at(-1)) done();
  await sleep(1500); await pause();
}

for (const [size, px, density, font, wide] of [['phone', null, 0, 1, false], ['smallest', '720x1280', 360, 1, false], ['smallest-big-text', '720x1280', 360, 2, false], ['tablet', '1600x2560', 320, 1, false], ['tablet-lying', '2560x1600', 320, 1, true]].filter((s) => !ONLY.length || ONLY.includes(s[0]))) {
  if (px) {
    // FLACie closed whole before the screen or the text size changes
    await pause(); sh(`am force-stop ${PKG}`); await sleep(600);
    sh(`wm size ${px}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(4000); measure(); await launch();
  }
  if (!isNp(await openNowPlaying())) { check(`${size}: Now Playing opens`, false, words(dump())); continue; }
  await mark(size, size === 'phone' || size.startsWith('tablet'));
  await breathing(size, true);
  if (size === 'phone') {
    await flip(false); await coverPage(); await breathing(size, false); await flip(true);
  }
  await graphs(size, wide);
  await lyrics(size, wide);
}
done();
