// The edges of the phone's Now Playing, read from the screen's own pixels (25 Dec):
//   1n8 no hard band behind the status bar or the gesture bar, on Lyrics and with a graph on the page: row by row down the screen's quiet left edge
//   1n7 the lyrics use the whole card: the first line within a tenth of its height, lines still seen down to 84 % of it, nothing sliced at either edge
//   node squad/test/check.mjs --walk "np-edges-android.mjs"
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn, dismissGuide, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8398)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.');
setAdb(arg('adb', '')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--colours', '--wavsec', '600', '--loud', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__lyrics?on=1&many=1`);
let bad = 0, n = 0; const check = (name, yes, info = '') => { n++; if (!yes) bad++; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const done = () => { console.log(`np-edges: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
const pause = async () => { for (let i = 0; i < 4 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };

/** The screen as raw pixels: a row's colour over [x0, x1), and how sharp the sharpest edge in it is (text on any ground). */
function screen() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4, px = (x, y) => at + (y * w + x) * 4;
  return { w, h,
    row(y, x0 = 2, x1 = 14) { const t = [0, 0, 0]; for (let x = x0; x < x1; x++) for (let i = 0; i < 3; i++) t[i] += b[px(x, y) + i] / (x1 - x0); return t; },
    // (the most a pixel differs from one 6 beside it: the edge of a letter. Darkest against brightest over the whole row took the cover's glow behind the page for text, 40 where nothing stood, 27 Dec)
    ink(y, x0, x1) { let m = 0; const v = (x) => { const o = px(x, y); return (b[o] + b[o + 1] + b[o + 2]) / 3; }; for (let x = x0; x < x1 - 6; x += 2) m = Math.max(m, Math.abs(v(x + 6) - v(x))); return m; } };
}
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const inset = (type) => { const m = new RegExp(`type=${type}[^\\n]*?frame=\\[\\d+,(\\d+)\\]\\[\\d+,(\\d+)\\]`).exec(sh('dumpsys window', { quiet: true })); return m ? Number(m[2]) - Number(m[1]) : 0; };
const UP = inset('statusBars') || 63, DOWN = inset('navigationBars') || 63;
/** The largest step between two neighbouring rows round each bar: a glow or a fade goes by one or two at a time, a band by all of it at once. */
function bands(name) {
  const s = screen(), step = (from, to) => { let most = 0, y0 = 0; for (let y = from; y < to; y++) { const d = far(s.row(y), s.row(y + 1)); if (d > most) { most = d; y0 = y; } } return [most, y0]; };
  for (const [where, from, to] of [['status bar', Math.max(2, UP - 40), UP + 60], ['gesture bar', s.h - DOWN - 60, s.h - 3]]) {
    const [d, y] = step(from, to); check(`${name}: no hard band at the ${where}`, d <= 8, `largest step ${d.toFixed(1)} of 255, at ${y} of ${s.h}`);
  }
  shot(path.join(SHOTS, `edges-${name.toLowerCase().replace(/\W+/g, '-')}.png`));
}

await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); tapNav('Library'); await sleep(1500); await openSongs();
const song = (x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850;
const row = (await waitUi((u) => u.some(song), 40000, 1000))?.find(song); if (!row) { check('a song in the list', false); done(); }
tapNode(row); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(250); await sleep(1500); await pause();
const bar = (await waitUi((u) => u.some((x) => /\. Open Now Playing/.test(label(x))), 20000, 700))?.find((x) => /\. Open Now Playing/.test(label(x))); if (!bar) { check('the bar', false); done(); }
const foot = (re) => (dump() ?? []).find((x) => re.test(label(x)) && x.cy > 1500);
for (let i = 0; i < 3 && !foot(/^Lyrics$/); i++) { tapAt(Math.round(bar.x1 + bar.w * .1), bar.cy); await waitUi((u) => u.some((x) => /^Lyrics$/.test(label(x)) && x.cy > 1500), 8000, 500); }

// ---- Lyrics ----
const line = (x) => /(city lights|heartbeat|almost home|night begin|good as this|never let it go).* \d+$/i.test(label(x));
{ const b = foot(/^Lyrics$/); if (!b) { check('the Lyrics button', false, (dump() ?? []).map(label).filter(Boolean).slice(-14).join(' | ')); done(); } tapNode(b); }
let u = await waitUi((v) => v.some(line), 20000, 500); check('lyrics show', !!u); if (!u) { shot(path.join(SHOTS, 'no-lyrics.png')); done(); }
await sleep(1500); bands('Lyrics');
{ // the card is the list that scrolls under the lines; to its very top first
  for (let i = 0; i < 6; i++) sh('input swipe 540 700 540 1500 120'); await sleep(1500); u = dump() ?? [];
  const first = u.filter(line).sort((a, b) => a.cy - b.cy)[0], box = u.filter((x) => x.scrollable && x.y1 <= first?.y1 && x.y2 >= first?.y2).sort((a, b) => a.h - b.h)[0];
  if (!first || !box) check('the list of lines', false, `line ${!!first}, list ${!!box}`);
  else {
    const top = (first.y1 - box.y1) / box.h; check('the first line stands within a tenth of the card', top <= .1 && / 1$/.test(label(first)), `${label(first)} at ${(top * 100).toFixed(1)} % of ${box.h} px`); shot(path.join(SHOTS, 'lyrics-top.png'));
    sh('input swipe 540 1400 540 900 600'); await sleep(1500);
    const s = screen(), x0 = box.x1 + 10, x1 = box.x2 - 10, most = (a, b) => { let m = 0; for (let y = Math.round(box.y1 + box.h * a); y < box.y1 + box.h * b; y++) m = Math.max(m, s.ink(y, x0, x1)); return Math.round(m); };
    const head = most(0, .012), end = most(.988, 1), mid = most(.3, .6), low = most(.74, .84); shot(path.join(SHOTS, 'lyrics-middle.png'));
    check('nothing is sliced at the top or the bottom: the lines fade out there', head <= mid * .35 && end <= mid * .35, `ink ${head} at the top, ${mid} in the middle, ${end} at the bottom`);
    check('lines are still seen down to 84 % of the card', low >= 40, `ink ${low}`);
  } }

// ---- graphs on the page ----
{ const b = foot(/^Visual/); if (!b) { check('the Visualisers button', false); done(); } tapNode(b); await sleep(2500); bands('Visualisers');
  const t = (dump() ?? []).find((x) => label(x) === 'Ribbons'); if (!t) check('a graph to open', false); else {
    tapNode(t); key('KEYCODE_MEDIA_PLAY'); await sleep(2500); bands('Ribbons, playing'); key('KEYCODE_MEDIA_PAUSE'); } }

// ---- the same edges on the smallest phone, with bigger letters, and on an open fold: the graph that is open, then the lyrics ----
const usual = () => { sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true }); };
process.on('exit', usual);
for (const [name, size, density, font] of [['320', '720x1280', 360, 1], ['320 big text', '720x1280', 360, 1.3], ['S22 big text', '1080x2340', 480, 1.3], ['fold open', '2176x1812', 420, 1]]) {
  sh(`wm size ${size}; wm density ${density}; settings put system font_scale ${font}`, { quiet: true }); await sleep(5000);
  const h = Number(size.split('x')[1]), at = async (re) => (await waitUi((v) => v.some((x) => re.test(label(x)) && x.cy > h * .12), 8000, 700))?.find((x) => re.test(label(x)) && x.cy > h * .12);
  bands(`${name}, as it was left`);
  // (with little room Lyrics is in the ⋯ of the page)
  // (they can be on already from the shape before; and on an open fold their button stands at the top of the right half: both were called missing, 26 Dec)
  // (a screen that could not be read is read again: taken for a page without words, the press closed the lyrics that were open, 27 Dec)
  const first = await waitUi((v) => v.some((x) => /^(Close Now Playing|Back to the cover)$/.test(label(x))), 12000, 700); if (!first) console.log(`NUMBER ${name}: the player was not read before the press`);
  if ((first ?? []).some(line)) { check(`${name}: the lyrics are on the page`, true); bands(`${name}, lyrics`); continue; }
  // (the shortest screens have no row of buttons under a card, by plan: back to the cover, by the cover in the card, and its ⋯ has Lyrics)
  if (!first?.some((x) => /^(Lyrics|More|More options)$/.test(label(x)) && x.cy > h * .12)) { const c = first?.find((x) => /^Back to the cover$/.test(label(x))); if (c) { tapNode(c); await sleep(2500); } }
  let b = await at(/^Lyrics$/); if (!b) { const more = await at(/^More$|^More options/); if (more) { tapNode(more); await sleep(1500); b = await at(/^Lyrics$/); } }
  if (!b) { check(`${name}: Lyrics to open`, false, (dump() ?? []).map(label).filter(Boolean).slice(0, 24).join(' | ')); shot(path.join(SHOTS, `no-lyrics-${h}.png`)); continue; }
  // (waited for: a second press on a page that was only slow closed it again, 27 Dec)
  // (where the row and the next song's line stood before the press and after it: a line that comes or goes would move the button from under the finger)
  const stand = (v) => (v ?? []).filter((x) => /^(Lyrics|Visualisers|More|More options|UP NEXT|Close Now Playing|Back to the cover)$/.test(label(x))).map((x) => `${label(x)} ${x.x1},${x.y1}-${x.x2},${x.y2}`).join('; ') || 'nothing read';
  const before = stand(dump() ?? dump());
  tapNode(b); const shown = await waitUi((v) => v.some(line), 12000, 800);
  if (!shown) { console.log(`NUMBER ${name}: pressed ${b.cx},${b.cy}`); console.log(`NUMBER ${name} before: ${before}`); console.log(`NUMBER ${name} after: ${stand(dump())}`); }
  check(`${name}: the lyrics are on the page`, !!shown, shown ? '' : (dump() ?? []).map(label).filter(Boolean).slice(0, 18).join(' | ')); if (!shown) shot(path.join(SHOTS, `lyrics-away-${h}.png`)); bands(`${name}, lyrics`);
}
done();
