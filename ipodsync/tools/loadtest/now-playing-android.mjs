// Which colours Now Playing stands in, and for how long, when it opens and when a song starts (4d4, 23 Dec): the app says it in its log (ColourSignal.kt),
// the screen's own pixels say whether the strip behind the clock and the page under it are one. Drawn album covers, the mock Jellyfin only.
// Jellyfin's mark beside the quality (4j3, 4k9, 25 Dec): in the page's own colour, readable, on the quality's own ground; also on a tablet and with big text.
// Before and after pictures: page-android.mjs --run now-playing-android.mjs --old v1.0.0-b149.112 (the last with the mark in its own blue and purple)
//   node squad/test/check.mjs --walk "now-playing-android.mjs"      --look: print the numbers only, never fail (an older build)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { adb, requireEmulator, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, mediaSession, shot, waitUi } from './adbui.mjs';
import { PKG, launch, signIn, dismissGuide, tapNav } from './signin-android.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), MOCK = `http://127.0.0.1:${PORT}`, SHOTS = arg('shots', '.'), LOOK = process.argv.includes('--look');
setAdb(arg('adb', '')); requireEmulator();
const mock = spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--colours', '--wavsec', '180', '--loud', '1'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK); await fetch(`${MOCK}/__dj?web=http://10.0.2.2:${PORT}`);
let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : LOOK ? 'LOOK' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };

/** What Now Playing said about its colours since [mark]: each state with when it began. */
let mark = 0;
const said = () => [...sh('logcat -d -v epoch -s FLACieColour:I', { quiet: true }).matchAll(/^\s*(\d+\.\d+).*?now-playing (cover|last|default|waiting|none|gone) after (\d+) ms (\S+)/gm)]
  .map((m) => ({ at: Math.round(Number(m[1]) * 1000), from: m[2], ms: Number(m[3]), key: m[4] })).filter((x) => x.at > mark);
const now = () => { mark = Math.round(Number(sh('date +%s.%N').trim()) * 1000); };
/** Until the cover's colours are in; the time each other state was on the page. */
async function colours(name, ms = 30000) {
  let s = []; for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) { s = said(); if (s.at(-1)?.from === 'cover') break; }
  const cover = s.filter((x) => x.from === 'cover').at(-1), fell = s.filter((x) => x.from === 'default');
  console.log(`${name}: ${s.map((x) => `${x.from} ${x.ms} ms`).join(', ') || 'nothing said'}`);
  check(`${name}: the page gets its cover's colours`, !!cover, cover ? `read ${cover.ms} ms after it opened` : `it said: ${s.map((x) => `${x.from} ${x.ms}`).join(', ') || 'nothing'}; the log's last: ${sh('logcat -d -v epoch -s FLACieColour:I', { quiet: true }).trim().split('\n').slice(-3).map((x) => x.replace(/\s+/g, ' ').slice(0, 90)).join(' / ')}; since ${mark}`);
  check(`${name}: never the fallback's`, !fell.length, fell.length ? `the fallback showed until ${cover?.ms ?? '?'} ms, then a fade` : '');
  return cover?.ms ?? null;
}
/** The screen as raw pixels, one colour averaged over a row's quiet left edge. */
function edges() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), at = b.length - w * h * 4;
  return (y) => { const t = [0, 0, 0]; for (let x = 2; x < 14; x++) { const o = at + (y * w + x) * 4; for (let i = 0; i < 3; i++) t[i] += b[o + i] / 12; } return t.map(Math.round); };
}
const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));
const strip = (name) => { const e = edges(), up = e(100), under = e(156); check(`${name}: the strip behind the clock is the page's own`, far(up, under) <= 24, `${up} over ${under}`); };
/** The playing bar, once it stands still: it slides in, and its place read on the way was beside it later (23 Dec: every tap went under it, and the
 * Library's own colours were measured as Now Playing's). */
const isBar = (x) => /\. Open Now Playing/.test(label(x));
const bar = async () => { let was = null; for (const end = Date.now() + 60000; Date.now() < end; await sleep(500)) { const n = (dump() ?? []).find(isBar); if (n && was && n.cx === was.cx && n.cy === was.cy) return n; was = n ?? null; } return was; };
/** Its cover, not its middle: on a 411 dp phone the DJ's button begins right beside the middle, and a tap there opened the DJ's panel (23 Dec). */
const left = (b) => Math.round(b.x1 + b.w * .1);
const spoke = (s) => s.some((x) => x.from !== 'gone');
/** Taps the bar until Now Playing says something of itself; a first tap that did nothing is a failure too, and it says how many it took. */
async function openFrom(b) { for (let i = 1; i <= 4; i++) { tapAt(left(b), b.cy); for (let k = 0; k < 20; k++) { if (spoke(said())) return i; await sleep(250); } } return 0; }

/** A part of the screen's pixels. */
function pixels() {
  const b = adb(['exec-out', 'screencap'], { buffer: true }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), off = b.length - w * h * 4;
  return (n, part = 1) => { const out = [], mx = n.w * (1 - part) / 2, my = n.h * (1 - part) / 2;
    for (let y = Math.max(0, Math.round(n.y1 + my)); y < Math.min(h, n.y2 - my); y++) for (let x = Math.max(0, Math.round(n.x1 + mx)); x < Math.min(w, n.x2 - mx); x++) { const i = off + (y * w + x) * 4; out.push([b[i], b[i + 1], b[i + 2]]); }
    return out; };
}
/** The colour most of [px] are of (roughly: in steps of 8). */
const most = (px) => { const m = new Map(); for (const p of px) { const k = p.map((v) => v >> 3).join(); const e = m.get(k) ?? [0, p]; e[0]++; m.set(k, e); } return [...m.values()].sort((a, b) => b[0] - a[0])[0]?.[1] ?? [0, 0, 0]; };
const lum = (p) => { const c = p.map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
const hsl = ([r, g, b]) => { const M = Math.max(r, g, b), d = M - Math.min(r, g, b); return { h: !d ? 0 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4), d }; };
/** Jellyfin's mark on the open Now Playing. The music is paused for the reading (a moving page gives no dump) and goes on after it. On a weak signal the bars' own chip
 * stands where the quality and the mark stand (by design), so the next song is asked for. Where [must] is false a screen without the quality row is let be. */
async function jellyfin(name, must = true) {
  let u = [], m = null;
  for (let i = 0; i < 3; i++) {
    key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); u = dump() ?? []; m = u.find((x) => label(x) === 'Playing from Jellyfin');
    if (m || !u.some((x) => /^Weak signal/.test(label(x)))) break;
    key('KEYCODE_MEDIA_NEXT'); await sleep(4000);
  }
  shot(path.join(SHOTS, `mark-${name}.png`));
  if (!m) { if (must) check(`${name}: Jellyfin's mark is on Now Playing`, false, u.map(label).filter(Boolean).slice(0, 24).join(' | ')); else console.log(`SKIP ${name}: no quality row on this screen, so no mark`); key('KEYCODE_MEDIA_PLAY'); return; }
  const [W] = (sh('wm size', { quiet: true }).match(/(\d+)x(\d+)(?![\s\S]*\d+x\d+)/) ?? [0, 1080]).slice(1).map(Number);
  check(`${name}: the mark is whole`, m.x1 >= 0 && m.x2 <= W && m.w > 0 && m.h >= m.w * .5, `${m.x1}-${m.x2} of ${W}, ${m.w}x${m.h}`);
  const at = pixels(), chip = at(m), ground = most(chip), ink = chip.filter((p) => contrast(p, ground) > 2).sort((a, b) => contrast(b, ground) - contrast(a, ground)), solid = ink.slice(0, Math.ceil(ink.length / 2));
  const colour = [0, 1, 2].map((i) => solid.map((p) => p[i]).sort((a, b) => a - b)[solid.length >> 1] ?? 0);
  check(`${name}: the mark reads on its ground`, solid.length > 10 && contrast(colour, ground) >= 4.3, `${colour} on ${ground}, ${contrast(colour, ground).toFixed(1)} to 1`);
  const play = u.filter((x) => /^(Play|Pause)$/.test(label(x))).sort((a, b) => b.w * b.h - a.w * a.h)[0], theme = play ? most(at(play, .6)) : null, c = hsl(ground), t = theme && hsl(theme), gold = u.some((x) => /^HI-?RES\b/i.test(label(x))) && c.h >= 30 && c.h <= 55;
  check(`${name}: the mark's part wears the cover's colour, as the Play button does, or gold for Hi-Res (4u6)`, gold || !!t && (t.d < 40 || c.d < 40 || Math.abs((c.h - t.h + 540) % 360 - 180) <= 30), `part ${ground} hue ${Math.round(c.h)}, Play ${theme} hue ${t ? Math.round(t.h) : '-'}`);
  // one label in one box (4u6; 5c6, 1 Jan: one ground behind the mark and the words, where the mark had one of its own): the mark first, the quality right beside it,
  // the same ground under both and between them, and the page beside the box another colour
  const q = u.find((x) => /^(FLAC|HI-?RES|ALAC|WAV|MP3|AAC|OGG|OPUS)\b/i.test(label(x)) && Math.abs(x.cy - m.cy) < m.h);
  if (q) {
    const part = (x1, x2) => most(at({ ...m, x1, x2, w: x2 - x1, cx: (x1 + x2) / 2 })), g = most(at(q)), gap = part(m.x2 + 2, q.x1 - 2), page = part(m.x1 - m.w - 2, m.x1 - m.w + 4);
    check(`${name}: the mark is the first part of the quality's label`, m.x2 <= q.x1 + 2 && q.x1 - m.x2 < m.w, `mark ${m.x1}-${m.x2}, quality from ${q.x1}`);
    check(`${name}: one box behind the mark and the quality (5c6)`, far(g, ground) <= 12 && far(gap, ground) <= 12 && far(page, ground) > 12, `mark on ${ground}, between ${gap}, quality on ${g}, the page beside it ${page}`);
  }
  key('KEYCODE_MEDIA_PLAY');
}

for (const s of ['window', 'transition']) sh(`settings put global ${s}_animation_scale 1`); sh('settings put global animator_duration_scale 1');   // its fades as at home
sh('logcat -G 8M', { quiet: true });
await signIn(`http://10.0.2.2:${PORT}`); await dismissGuide(); await sleep(3000);
tapNav('Library'); await sleep(2500); for (let i = 0; i < 6; i++) { const n = (dump() || []).find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (n) { tapNode(n); break; } sh('input swipe 540 1600 540 900 400'); await sleep(1200); }
const row = (await waitUi((n) => n.some((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850), 40000, 1000))?.find((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1850);
if (!row) { shot(path.join(SHOTS, 'no-song.png')); check('a song in the list', false); process.exit(1); }

// 1. a song starts and Now Playing is opened at once (the bar's place is known: it is always the same)
tapNode(row); const b1 = await bar(); if (!b1) { shot(path.join(SHOTS, 'no-bar.png')); check('the bar', false); process.exit(1); }
now(); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); { const taps = await openFrom(b1); check('a tap on the bar opens Now Playing', taps === 1, `${taps || 'none of 4'} tap${taps === 1 ? '' : 's'} at ${left(b1)},${b1.cy}${taps ? '' : `; on the screen: ${(dump() ?? []).map(label).filter(Boolean).slice(0, 12).join(' | ')}`}`); if (!taps) { shot(path.join(SHOTS, 'not-open.png')); process.exit(1); } } await colours('opened from the bar'); await sleep(1500); shot(path.join(SHOTS, 'opened.png')); strip('opened from the bar');
const frames = () => { const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }); console.log('frames while it opened:', ['Total frames rendered', 'Janky frames', '50th percentile', '90th percentile', '95th percentile'].map((k) => (g.match(new RegExp(`^\\s*${k}: .*`, 'm')) || [''])[0].trim()).join(', ')); }; frames();

// 2. the next song, five times, each cover new to it. (The songs before the pressed one stay in the queue and come right after it since 30 Dec, 4z9: three of one
// album in a row, whose cover is there already and says nothing. Those are passed over, by the album the phone names.)
const album = () => (mediaSession().description ?? '').split(', ').pop();
for (let i = 1, was = album(), past = 0; i <= 5; i++) { now(); key('KEYCODE_MEDIA_NEXT');
  { await sleep(900); const is = album(); if (is && is === was && past < 12) { past++; i--; await sleep(1200); continue; } was = is; }
  await colours(`next song ${i}`); await sleep(1500); if (i === 1 || i === 5) { strip(`next song ${i}`); shot(path.join(SHOTS, `next-${i}.png`)); } }

await jellyfin('phone'); await sleep(1500);

// 3. the app started again and Now Playing opened as soon as there is a bar, three times: no colours have been read since it started
for (let i = 1; i <= 3; i++) {
  key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); key('KEYCODE_HOME'); await sleep(1500); sh(`am force-stop ${PKG}`); await sleep(1000);
  now(); launch(); tapAt(left(b1), b1.cy);
  for (let k = 0; k < 60 && !said().length; k++) { tapAt(left(b1), b1.cy); await sleep(250); }   // pressed until the page says something: the first moment it can be opened
  if (!said().length) { shot(path.join(SHOTS, `cold-${i}.png`)); check(`started again ${i}: Now Playing opens`, false); continue; }
  shot(path.join(SHOTS, `cold-${i}-first.png`)); await colours(`started again ${i}`); await sleep(1500); strip(`started again ${i}`); shot(path.join(SHOTS, `cold-${i}.png`));
}
// 4. the mark on a tablet and with big text (the app closed whole before the screen changes)
try {
  for (const [name, size, density, font, must] of [['tablet', '1600x2560', 320, 1, true], ['big-text', '', 0, 1.3, false]]) {
    key('KEYCODE_MEDIA_PAUSE'); await sleep(1000); sh(`am force-stop ${PKG}`); await sleep(600);
    sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); if (size) { sh(`wm size ${size}`); sh(`wm density ${density}`); } sh(`settings put system font_scale ${font}`); await sleep(4000);
    launch(); const b = await bar(); if (!b) { shot(path.join(SHOTS, `no-bar-${name}.png`)); check(`${name}: the bar`, false); continue; }
    now(); if (!await openFrom(b)) { shot(path.join(SHOTS, `not-open-${name}.png`)); check(`${name}: Now Playing opens`, false); continue; }
    await colours(name); key('KEYCODE_MEDIA_PLAY'); await sleep(2000); await jellyfin(name, must);
  }
} finally { sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); sh('settings put system font_scale 1.0'); }
sh(`am force-stop ${PKG}`); console.log(ok ? 'now-playing: all passed' : 'now-playing: see above'); process.exit(ok || LOOK ? 0 : 1);
