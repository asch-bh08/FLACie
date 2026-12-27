// Four small things of 24 Dec on the phone, at its own size, on the smallest one (with the usual and the biggest text) and on a tablet. Prints PASS/FAIL lines.
//   4j1  no DJ button floats over Home (gone with 4k8)
//   4j3  Jellyfin's mark on Now Playing wears the colour of the quality beside it and reads on its chip
//   4j0  the breathing cover's switch is the last row of the visualisers, under Bit rate, and says what it does
//   4i8  pictures of the open graphs while a song plays: that no cover lies behind them is looked at, not measured (so is: no wave sign before the quality)
//   node squad/test/check.mjs --walk "np-small-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, has, find, label, tapNode, drag, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8299)), SHOTS = arg('shots', 'C:/wt/android-shots/np-small'), PKG = 'app.flacie';
const ONLY = arg('only', '');   // --only marks: Jellyfin's mark alone, on Now Playing, in the song rows and on Info (4n2, 4p4, 4p5)
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// a minute with a beat and a tune, so the graphs have something to draw (the mock's own songs are silent)
const MUSIC = path.join(SHOTS, 'music.wav');
{ const R = 22050, n = R * 60, w = Buffer.alloc(44 + n * 4); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 4, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(2, 22);
  w.writeUInt32LE(R, 24); w.writeUInt32LE(R * 4, 28); w.writeUInt16LE(4, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 4, 40);
  const notes = [220, 277, 330, 440, 370, 330, 277, 247];
  for (let i = 0; i < n; i++) { const t = i / R, beat = t % .5, v = Math.sin(2 * Math.PI * 55 * beat) * Math.exp(-beat * 9) * .6 + Math.sin(2 * Math.PI * notes[Math.floor(t * 4) % 8] * t) * .3 + (Math.random() - .5) * .2;
    const s = Math.round(Math.max(-1, Math.min(1, v)) * 30000); w.writeInt16LE(s, 44 + i * 4); w.writeInt16LE(Math.round(s * .7), 46 + i * 4); }
  fs.writeFileSync(MUSIC, w); }
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30', '--colours', '--album-art', '0', '--audio', MUSIC], { stdio: 'ignore', windowsHide: true });
const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const snap = (n) => shot(path.join(SHOTS, n + '.png'));
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) snap(`failed-${results.length}`); };
const done = () => { reset(); const f = results.filter((r) => !r).length; console.log(`np-small: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const words = (u) => (u || []).map(label).filter(Boolean).slice(0, 40).join(' | ');

/** The screen, read while nothing plays: a moving screen is never still, and uiautomator gives nothing. */
const pause = async () => { if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };
const read = async () => { await pause(); for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(900); } return dump() || []; };
let W = 1080, H = 2400, DP = 2.625;
const measure = () => { const s = sh('wm size', { quiet: true }), d = sh('wm density', { quiet: true });
  const m = /Override size: (\d+)x(\d+)/.exec(s) || /Physical size: (\d+)x(\d+)/.exec(s), dd = /Override density: (\d+)/.exec(d) || /Physical density: (\d+)/.exec(d);
  W = Number(m[1]); H = Number(m[2]); DP = Number(dd[1]) / 160; };
// a tab: the lowest thing with exactly its name (a tablet may have them in a rail at the side)
const tapNav = async (name) => { const n = (await read()).filter((x) => label(x).toLowerCase() === name.toLowerCase()).sort((a, b) => b.cy - a.cy || a.cx - b.cx)[0]; if (n) tapNode(n); await sleep(1800); return !!n; };
const launch = async () => { sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(4000); };
/** FLACie closed whole before the screen or the text size changes (the emulator itself stopped when graphs opened in an app that had lived through one, viz walk). */
const setScreen = async (size, density, font) => {
  await pause(); sh(`am force-stop ${PKG}`); await sleep(600); reset();
  if (size) { sh(`wm size ${size}`); sh(`wm density ${density}`); }
  sh(`settings put system font_scale ${font}`); await sleep(4000); measure(); await launch();
};

// ---- 4j1: Home, step by step ----
// (4k8, 25 Dec: the button that floated over the pages is gone, Search held asks the DJ. So: at no place of Home does it come back)
const isDj = (x) => /^Ask the DJ how$/.test(label(x));
async function djWalk(size) {
  await tapNav('Home');
  let read1 = 0, back = 0;
  for (let step = 0; step < 6; step++) { const u = await read(); if (u.length > 5) read1++; if (u.some(isDj)) back++; drag(W / 2, H * .7, W / 2, H * .35); await sleep(700); }
  snap(`${size}-home-end`);
  check(`${size}, 4j1: no DJ button floats over Home`, read1 >= 3 && !back, `${read1} places read, seen at ${back}`);
}

// ---- Now Playing ----
const isMark = (x) => /^Playing from Jellyfin$/.test(label(x));
const isNp = (u) => !!u && u.some((x) => isMark(x) || /^(Close Now Playing|Collapse|Close player|Add to liked songs|Remove from liked songs)/.test(label(x)));
const barNext = (u) => u.filter((x) => label(x) === 'Next' && x.cy > H * .6).sort((a, b) => b.cy - a.cy)[0];
async function openNowPlaying() {
  let u = await read(); if (isNp(u)) return u;
  const cover = u.find((x) => /Open Now Playing/.test(label(x))), next = barNext(u);
  if (cover) tapNode(cover); else if (next) sh(`input tap ${Math.round(W * .3)} ${next.cy}`); else return null;
  await sleep(2500); u = await read(); const ok = u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(800); u = await read(); }
  return isNp(u) ? u : null;
}
// a Play button: named so, and of a button's size (the big cover is named "Play ..." too, and is no button)
const isPlay = (x) => /^(Play|Pause)( |$)/.test(label(x)) && x.w > 0 && x.w <= 120 * DP && x.h > 0 && x.h <= 120 * DP;
async function playSomething() {
  await tapNav('Home');
  let u = await read(); if (barNext(u)) return true;
  for (let i = 0; i < 8; i++) {
    const p = u.find((x) => isPlay(x) && x.cy > H * .1 && x.cy < H * .8) ?? u.find((x) => /^Play /.test(label(x)) && x.cy < H * .8);
    if (p) { tapNode(p); for (let k = 0; k < 60 && mediaSession().state !== 3; k++) await sleep(300); if (mediaSession().state === 3) break; }
    drag(W / 2, H * .65, W / 2, H * .4); await sleep(1000); u = await read();
  }
  await sleep(1500); return !!barNext(await read());
}

// ---- 4j3: the mark's colour, read from the screen itself ----
function pixels() {
  const b = adb(['exec-out', 'screencap'], { buffer: true, timeout: 30000 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), off = b.length - w * h * 4;
  return (n, part = 1) => { const out = [], mx = n.w * (1 - part) / 2, my = n.h * (1 - part) / 2;
    for (let y = Math.max(0, Math.round(n.y1 + my)); y < Math.min(h, n.y2 - my); y++) for (let x = Math.max(0, Math.round(n.x1 + mx)); x < Math.min(w, n.x2 - mx); x++) { const i = off + (y * w + x) * 4; out.push([b[i], b[i + 1], b[i + 2]]); }
    return out; };
}
/** The colour most of [px] are of (roughly: in steps of 16). */
const most = (px) => { const m = new Map(); for (const p of px) { const k = p.map((v) => v >> 4).join(); const e = m.get(k) ?? [0, p]; e[0]++; m.set(k, e); } return [...m.values()].sort((a, b) => b[0] - a[0])[0]?.[1] ?? [0, 0, 0]; };
const lum = (p) => { const c = p.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
const hsl = ([r, g, b]) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); return { h: !d ? 0 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4), d }; };
async function mark(size, must) {
  for (let song = 1; song <= 2; song++) {
    const u = await openNowPlaying(); if (!u) { check(`${size}, 4j3: Now Playing opens`, false, words(dump())); return; }
    const m = u.find(isMark); snap(`${size}-np-${song}`);
    if (!m) { if (must) check(`${size}, 4j3: Jellyfin's mark is on Now Playing`, false, words(u)); else console.log(`SKIP ${size}, 4j3: this small screen shows no quality row, so no mark (see ${size}-np-${song}.png)`); return; }
    const play = u.filter((x) => /^(Play|Pause)$/.test(label(x))).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    await sleep(600); const at = pixels(), chip = at(m), ground = most(chip);
    const ink = chip.filter((p) => contrast(p, ground) > 2).sort((a, b) => contrast(b, ground) - contrast(a, ground)), solid = ink.slice(0, Math.ceil(ink.length / 2));
    const colour = [0, 1, 2].map((i) => solid.map((p) => p[i]).sort((a, b) => a - b)[solid.length >> 1] ?? 0), theme = play ? most(at(play, .6)) : null;
    check(`${size}, 4j3, song ${song}: the mark reads on its chip`, solid.length > 10 && contrast(colour, ground) >= 4.3, `${colour} on ${ground}, ${contrast(colour, ground).toFixed(1)} to 1`);
    // (4s6, 27 Dec: the mark wears the very ink of the quality beside it, whatever that is, FLAC in the page's colours too; the walk still asked for green, 52160507083)
    const c = hsl(colour), t = theme && hsl(theme), beside = u.find((x) => /^(HI-?RES|FLAC)\b/i.test(label(x)) && Math.abs(x.cy - m.cy) < 24 * DP);
    let same = null, words2 = `Play ${theme} hue ${t ? Math.round(t.h) : '-'}`;
    if (beside) { const px = at(beside), under = most(px), lit = px.filter((p) => contrast(p, under) > 2).sort((a, b) => contrast(b, under) - contrast(a, under)), full = lit.slice(0, Math.ceil(lit.length / 2));
      const text = [0, 1, 2].map((i) => full.map((p) => p[i]).sort((a, b) => a - b)[full.length >> 1] ?? 0); same = full.length > 10 && text.every((v, i) => Math.abs(v - colour[i]) <= 40); words2 = `"${label(beside)}" ${text}`; }
    const gold = !beside || !/^HI/i.test(label(beside)) || (c.h >= 30 && c.h <= 55);
    check(`${size}, 4j3, song ${song}: it wears the colour of the quality beside it, or else the Play button's`, beside ? same && gold : !!t && (t.d < 40 || Math.abs((c.h - t.h + 540) % 360 - 180) <= 30), `mark ${colour} hue ${Math.round(c.h)}, ${words2}`);
    const q = u.find((x) => /^(FLAC|HI-RES|ALAC|WAV|MP3|AAC|OGG|OPUS)\b/i.test(label(x)) && Math.abs(x.cy - m.cy) < 24 * DP);
    console.log(`LOOK ${size}, 4j3, song ${song}: the quality reads "${q ? label(q) : '?'}"; no wave sign before it (${size}-np-${song}.png)`);
    const next = u.find((x) => label(x) === 'Next'); if (song === 1 && next) { tapNode(next); await sleep(3500); }
  }
}

// ---- 4n2, 4p4: song rows and Info ----
/** Jellyfin written out: words on the screen, not the mark's name for a screen reader. */
const word = (u) => u.filter((x) => /^\s*(from )?jellyfin\s*$/i.test(x.text ?? ''));
async function rows(size) {
  for (let i = 0; i < 3 && isNp(await read()); i++) { key('KEYCODE_BACK'); await sleep(1500); }
  // (Songs is one of Browse's tiles, below the playlists and Radio since 21 Dec: scrolled to, and whole above the mini player before it is pressed)
  await tapNav('Library'); let u = await read(), s = null; const tile = (v) => v.find((x) => /^Songs$/.test(label(x)) && x.cy < H * .7);
  for (let i = 0; i < 14 && !(s = tile(u)); i++) { drag(W / 2, H * .7, W / 2, H * .35); await sleep(900); u = await read(); }
  if (!s) { check(`${size}, 4n2: Songs is in the Library`, false, words(u ?? dump())); return; }
  tapNode(s); await sleep(4000); u = await read();
  // (the mock's first songs have names of their own, and the smallest screen shows one or two rows under the heading: a row is known by its ⋯)
  const row = (x) => /^More options for /.test(label(x)); for (let i = 0; i < 4 && u.filter(row).length < 2; i++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(1100); u = await read(); } snap(`${size}-songs`);
  check(`${size}, 4n2: the song rows are there and none writes Jellyfin`, u.filter(row).length >= 2 && !word(u).length, words(u));
  const out = u.filter((x) => /^Jellyfin$/.test(x.desc ?? '') && (x.x1 < 0 || x.x2 > W)); check(`${size}, 4p4: every mark in the rows is whole`, !out.length, `${u.filter((x) => /^Jellyfin$/.test(x.desc ?? '')).length} marks`);
  key('KEYCODE_BACK'); await sleep(1500);
  u = await openNowPlaying(); const at = (v) => v.filter((x) => /^(Song )?info$/i.test(label(x))).sort((p, q) => q.cy - p.cy)[0];
  if (u && !at(u)) { const more = find(u, /^More options$/); if (more) { tapNode(more); await sleep(1500); let o = null; for (let k = 0; k < 12 && !(o = find(await read(), /^Player options/)); k++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(1000); } if (o) { tapNode(o); await sleep(1500); } u = await read(); for (let i = 0; i < 6 && !at(u); i++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(900); u = await read(); } } }
  const b = u && at(u); if (!b) { check(`${size}, 4n2: Info can be opened`, false, words(u ?? dump())); return; }
  tapNode(b); await sleep(2500); u = await read(); snap(`${size}-info`); check(`${size}, 4n2: Info does not write Jellyfin`, !word(u).length, words(u));
  for (let i = 0; i < 3 && isNp(await read()); i++) { key('KEYCODE_BACK'); await sleep(1500); }
}

// ---- 4j0 and 4i8: the visualisers ----
const GRAPHS = /^(Ribbons|Round bars|Landscape|Drops|Spectrum|Visualizer|Spectrogram|Loudness|Circle|Waveform|Orbit|Skyline|Dust|Bars|Aura|Stereo|Mono)$/;
const isSwitch = (x) => /^Breathing cover, (on|off)\b/.test(label(x));
const tiles = (u) => u.filter((x) => GRAPHS.test(label(x)));
// the whole Ribbons tile: a sliver of it under the top bar passed for the wall's top, was pressed, and nothing opened (25 Dec)
const wholeRibbons = (u) => tiles(u).find((x) => label(x) === 'Ribbons' && x.h >= 90 * DP);
const openGraph = (u) => u.map((x) => /^(.+?)\. .*Tap for all the graphs/.exec(x.desc || label(x))?.[1]).find(Boolean);
/** A finger inside the wall: from its lowest graph up (or down) by a good part of it; the wall is only a part of the screen. */
const wallDrag = async (u, down = false) => {
  const all = [...tiles(u), ...u.filter((x) => isSwitch(x) || /^Bit rate, /.test(label(x)))]; if (!all.length) return false;
  const big = all.filter((n) => n.h >= 30 * DP), t = big.length ? big : all;   // (the finger is not put on a sliver at the wall's edge)
  const x = t[0].cx, low = Math.max(...t.map((n) => n.cy)), high = Math.min(...t.map((n) => n.cy)), far = Math.max(low - high, 90 * DP);
  if (down) drag(x, high, x, Math.min(H - 60 * DP, high + far)); else drag(x, low, x, Math.max(60 * DP, low - far));
  await sleep(1100); return true;
};
/** Drags the wall until [there] or until two drags in a row moved nothing (one finger now and then does nothing on a slow emulator: the walk took that for the wall's end, 25 Dec). */
const wallTo = async (u, there, down = false) => {
  let last = '', same = 0;
  for (let i = 0; i < 24 && !there(u) && same < 2; i++) {
    if (!await wallDrag(u, down)) break; u = await read();
    const now = u.map((x) => `${label(x)}@${x.cy}`).join(); same = now === last ? same + 1 : 0; last = now;
  }
  return u;
};
async function visualisers(size) {
  let u = await openNowPlaying(); if (!u) { check(`${size}, 4j0: Now Playing opens`, false, words(dump())); return; }
  const button = (v) => v.find((x) => /^(Visuals|Visualisers)$/.test(label(x)));
  if (!button(u)) { const more = find(u, /^More options$/); if (more) { tapNode(more); await sleep(1500); let o = null; for (let k = 0; k < 12 && !(o = (await read()).find((x) => /^Player options/.test(label(x)))); k++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(1000); } if (o) { tapNode(o); await sleep(1500); } u = await read(); }
    // with big text on the smallest phone the sheet lists Visualisers below what it shows at first: scrolled to (25 Dec)
    for (let i = 0; i < 6 && !button(u); i++) { drag(W / 2, H * .68, W / 2, H * .38); await sleep(900); u = await read(); } }
  const b = button(u); if (b) { tapNode(b); await sleep(2500); }
  u = await read(); if (!tiles(u).length && openGraph(u)) { key('KEYCODE_BACK'); await sleep(1500); u = await read(); }
  check(`${size}, 4j0: the visualisers open on their wall`, !!b && tiles(u).length > 0, words(u)); if (!tiles(u).length) return;
  u = await wallTo(u, wholeRibbons, true);
  snap(`${size}-wall-top`);
  { const s = u.find(isSwitch), first = tiles(u)[0]; check(`${size}, 4j0: no switch over the graphs`, !s || (!!first && s.cy > first.cy), s ? `switch at ${s.cy}` : ''); }
  u = await wallTo(u, (v) => v.some((x) => isSwitch(x) && x.h >= 58 * DP));
  snap(`${size}-wall-end`);
  const s = u.find(isSwitch), rate = u.find((x) => /^Bit rate, /.test(label(x)));
  check(`${size}, 4j0: the switch is at the wall's end, under Bit rate`, !!s && !!rate && s.cy > rate.cy && tiles(u).every((t) => t.cy < s.cy), s ? `switch ${s.y1}-${s.y2}, Bit rate ${rate ? rate.y2 : 'not in sight'}` : words(u));
  check(`${size}, 4j0: it is whole`, !!s && s.x1 >= 0 && s.x2 <= W && s.h >= 58 * DP, s ? `${s.w}x${s.h} at ${s.x1},${s.y1} on ${W}x${H}` : 'not there');
  check(`${size}, 4j0: on, and its second line says it moves with the music`, !!s && label(s) === 'Breathing cover, on. Moves softly with the music', s ? label(s) : 'not there');
  // 4i8: a few graphs open while the song plays, for the eye
  u = await wallTo(u, wholeRibbons, true);
  const r = wholeRibbons(u); if (r) { tapNode(r); await sleep(2000); }
  u = await read(); check(`${size}, 4i8: a graph opens`, openGraph(u) === 'Ribbons', openGraph(u) ?? words(u));
  const live = async (name) => { key('KEYCODE_MEDIA_PLAY'); await sleep(2500); snap(`${size}-graph-${name}`); await pause(); console.log(`LOOK ${size}, 4i8: no cover behind ${name} (${size}-graph-${name}.png)`); };
  if (openGraph(u)) await live('ribbons');
  for (let i = 0; i < 2; i++) { const p = find(await read(), 'Previous graph'); if (p) { tapNode(p); await sleep(1500); } }   // round past Bit rate to Stereo
  u = await read(); if (openGraph(u)) await live('stereo');
  for (let i = 0; i < 3; i++) { if (barNext(await read())) break; key('KEYCODE_BACK'); await sleep(1500); }
}

requireEmulator(); await requireMock(MOCK); reset(); measure();
process.on('exit', reset);   // (the screen and the text size are put back whatever happens)
process.on('uncaughtException', (e) => { check('the walk ran to its end', false, e?.message || String(e)); done(); });
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); measure(); await tapNav('Home'); await welcomeAway();

check('a song plays', await playSomething(), words(dump())); if (!results.at(-1)) done();   // (no bar, no Now Playing: nothing after it could say anything)
for (const [size, px, density, font] of [['phone', null, 0, 1], ['smallest', '720x1280', 360, 1], ['smallest-big-text', '720x1280', 360, 2], ['tablet', '1600x2560', 320, 1]]) {
  if (size !== 'phone') await setScreen(px, density, font);
  if (!barNext(await read()) && !await playSomething()) { check(`${size}: the player's bar is there`, false, words(dump())); continue; }
  if (!ONLY) await djWalk(size);
  await mark(size, size === 'phone' || size === 'tablet');
  await rows(size);
  if (!ONLY) await visualisers(size);
}
done();
