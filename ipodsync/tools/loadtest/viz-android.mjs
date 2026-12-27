// The visualisers on the phone (owner's picks B and C, 16 Dec, 1r5), on the emulator: the page opens on a wall of live graphs, a tapped one runs behind
// the whole player with its name on top, a swipe goes to the next, a tap or Back returns to the wall; and Dust as a glowing cloud (1r4). With shots.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, drag, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/motion');
// --part wall | narrow | off: one of its three parts, each on an emulator of its own (23 Dec: GitHub's emulator stopped by itself after ten minutes of graphs, five times,
// and every check after it failed); without it all three, one after another
// --dp 320 | 360: the narrow part's one width, so each has an emulator of its own (it stopped at the second width, 51392016922)
const DPS = arg('dp', '') ? [Number(arg('dp', ''))] : [360, 320];
const PART = arg('part', ''), does = (p) => !PART || PART === p; if (!/^(wall|narrow|off)?$/.test(PART)) throw new Error('--part wall, narrow or off');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// two minutes with a beat, a tune and a quiet verse, so the graphs have something to show (the made-up library's own songs are silent)
const MUSIC = path.join(SHOTS, 'music.wav');
{ const R = 44100, n = R * 120, w = Buffer.alloc(44 + n * 4); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 4, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(2, 22);
  w.writeUInt32LE(R, 24); w.writeUInt32LE(R * 4, 28); w.writeUInt16LE(4, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 4, 40);
  const notes = [220, 277, 330, 440, 370, 330, 277, 247]; let hiss = 0;
  for (let i = 0; i < n; i++) {
    const t = i / R, beat = t % .5, loud = .35 + .65 * Math.abs(Math.sin(t * .55)), f = notes[Math.floor(t * 4) % 8], e = Math.exp(-(t * 4 % 1) * 2.5); hiss = hiss * .6 + (Math.random() - .5) * .4;
    const kick = Math.sin(2 * Math.PI * (50 * beat + 12 * (1 - Math.exp(-beat * 30)))) * Math.exp(-beat * 9), tune = (Math.sin(2 * Math.PI * f * t) + .5 * Math.sin(4 * Math.PI * f * t) + .25 * Math.sin(10 * Math.PI * f * t)) * e * .4;
    const hat = hiss * Math.exp(-(t % .25) * 22) * 1.6, l = (kick * .55 + tune * .7 + hat) * loud, r = (kick * .55 + tune * .4 - hat) * loud;
    w.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l)) * 30000), 44 + i * 4); w.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r)) * 30000), 46 + i * 4);
  } fs.writeFileSync(MUSIC, w); }
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--audio', MUSIC], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`viz: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK);
// the shared sign-in (it reads the typed address back: this walk's own typed "http:" and went on, 51431256556)
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); shot(path.join(SHOTS, '0-nologin.png')); done(); }
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
// the graphs never stand still while a song plays, and the screen reader waits for a still screen: on GitHub's slow emulator it gave up after two minutes, read nothing and
// the song moved on (51441947093). So the song is paused for the reading and goes on after it.
const dumpSure = async () => {
  const on = mediaSession().state === 3; if (on) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); }
  try { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; }
  finally { if (on) { key('KEYCODE_MEDIA_PLAY'); await sleep(400); } }
};
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
// the bar (its Next button at the bottom), and putting it away: a swipe off the screen (owner, 7 Dec: the ✕ became a swipe)
const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
const swipeAway = (b) => sh(`input swipe 250 ${b.cy} 1000 ${b.cy} 140`);
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

const snapAt = (name) => shot(path.join(SHOTS, name + '.png'));
const finger = (what, x, y) => sh(`input motionevent ${what} ${x} ${y}`);
await playSong(0);
const bar = hideBtn(await dumpSure());
check('the bar shows', !!bar); if (!bar) { snapAt('1-no-bar'); done(); }
const at = (u, name) => u.find((x) => (x.desc || '').startsWith(name + '.') || label(x).startsWith(name + '.'));
const tile = (u, name) => u.find((x) => label(x) === name && x.cy > 250 && x.cy < 1500);
const breathing = (u) => u.find((x) => /^Breathing cover, (on|off)\b/.test(label(x)));
/** Down to the wall's end, where the breathing cover's switch is (4j0): the wall scrolls in its own part of the page, above the song's name. */
const toSwitch = async () => { let u = await dumpSure(); for (let i = 0; i < 12 && !(breathing(u)?.h > 60); i++) { drag(540, 1100, 540, 480); await sleep(1100); u = await dumpSure(); } return breathing(u); };
const onWall = (u) => !at(u, 'Ribbons') && u.filter((x) => /^(Ribbons|Round bars|Landscape|Drops|Spectrum|Visualizer|Spectrogram|Loudness|Circle|Waveform|Orbit|Skyline|Dust|Bars|Aura|Stereo)$/.test(label(x))).length >= 2;
if (does('wall')) {
// --part wall --dp 390: the whole wall part on a screen that many dp wide, for pictures beside the website's (4d6)
if (PART === 'wall' && arg('dp', '')) {
  sh(`am force-stop ${PKG}`); await sleep(500); sh(`wm density ${Math.round(1080 / DPS[0] * 160)}`, { quiet: true }); process.on('exit', () => { sh('wm density reset', { quiet: true }); }); await sleep(4000);
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(4000);
  if (!hideBtn(await dumpSure())) await playSong(0);
}
tapAt(420, hideBtn(await dumpSure())?.cy ?? bar.cy); check('Now Playing opens', !!await waitUi(isNp, 8000, 700)); await sleep(1500);
{ const u = dump(); const ok = u && u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(600); } }
// a swipe to the next one. GitHub's emulator, drawing in software, once lost the whole first swipe, and every check after it looked one graph behind (23 Dec):
// a swipe that left the same one open is done once more; one that went anywhere but to [name] is wrong
const swipeTo = async (name, wait) => {
  const open = (u) => u.map((x) => /^(.+?)\. .*Tap for all the graphs/.exec(x.desc || label(x))?.[1]).find(Boolean); const was = open(await dumpSure()); let u = [];
  for (let i = 0; i < 2; i++) { drag(850, 800, 250, 800); await sleep(wait); u = await dumpSure(); if (open(u) !== was) break; }
  return u;
};
// 1z2 (owner, 17 Dec: "…"): a library song's Info always has its rows, never "…"
{ const u = await dumpSure(); const i = u.find((x) => /^(Song info|Info)$/.test(label(x)) && x.cy > 1500);
  if (i) { tapNode(i); await sleep(2500); const v = (await dumpSure()).map(label).filter(Boolean); snapAt('1b-info');
    check('a song\'s Info has its rows', v.some((t) => /^album$/i.test(t)) && v.some((t) => /^artist$/i.test(t)) && !v.some((t) => /No details available/.test(t)), v.slice(0, 20).join(' | ')); }
  else check('a song\'s Info has its rows', false, 'no Info button'); }
{ const u = await dumpSure(); const b = u.find((x) => /^Visual/.test(label(x)) && x.cy > 1700); check('the Visuals button', !!b); if (!b) { snapAt('x-nobutton'); done(); } // the cards rise onto the wall one after another (VizIn, as the web): a 3 s screen recording around the tap, its frames kept for a look
  const adb = arg('adb', '') || process.env.ADB || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe');
  const rec = spawn(adb, ['shell', 'screenrecord', '--time-limit', '3', '/sdcard/wall.mp4'], { stdio: 'ignore' });
  key('KEYCODE_MEDIA_PAUSE'); await sleep(700); tapNode(b); await new Promise((r) => rec.on('exit', r)); key('KEYCODE_MEDIA_PLAY'); await sleep(800);
  try { execFileSync(adb, ['pull', '/sdcard/wall.mp4', path.join(SHOTS, 'wall-arriving.mp4')], { stdio: 'ignore' }); } catch { } }
await sleep(2500); let u2 = await dumpSure(); snapAt('2-wall');
// 3t1 (22 Dec), 4d6 and 4j0 (24 Dec): the breathing cover's switch is not over the wall but its last row, looked at below; the picked graphs each have a page of their own
{ const o = tile(u2, 'Ribbons'), m = breathing(u2); check('the wall begins with the graphs, no switch over them', !!o && (!m || m.cy > o.cy), m ? `the switch at ${m.cy}` : '');
  tapNode(o || { cx: 300, cy: 700 }); await sleep(2500); check('a tapped one takes the page', !!at(await dumpSure(), 'Ribbons')); snapAt('2a-ribbons');
  for (const name of ['Round bars', 'Landscape', 'Drops']) { const u = await swipeTo(name, name === 'Landscape' ? 4000 : 2200); snapAt('2b-' + name.toLowerCase().replace(' ', '-')); check(`a swipe goes on to ${name}`, !!at(u, name)); }
  check('no arrows beside the name: a swipe changes the graph (4s4)', !find(await dumpSure(), 'Previous graph') && !find(await dumpSure(), 'Next graph'));
  key('KEYCODE_BACK'); await sleep(1500); drag(540, 1250, 540, 600); await sleep(1500); u2 = await dumpSure(); }
check('the wall shows the graphs, live', ['Spectrum', 'Visualizer', 'Spectrogram', 'Loudness'].every((n) => tile(u2, n)), u2.map(label).filter(Boolean).slice(0, 24).join(' | '));
check('the player is still there', u2.some((x) => /^(Pause|Play)$/.test(label(x))));
for (let i = 0; i < 3 && !tile(u2, 'Circle'); i++) { drag(540, 1250, 540, 800); await sleep(1200); u2 = await dumpSure(); }
tapNode(tile(u2, 'Circle') || { cx: 300, cy: 900 }); await sleep(2000); u2 = await dumpSure(); snapAt('3-circle');
check('a tapped graph takes the page', !!at(u2, 'Circle') && !tile(u2, 'Spectrum'));
for (const [n, name] of [[4, 'Waveform'], [5, 'Orbit'], [6, 'Skyline'], [7, 'Dust'], ['7b', 'Bars'], ['7c', 'Aura'], ['7d', 'Stereo'], ['7e', 'Bit rate']]) {
  u2 = await swipeTo(name, name === 'Dust' ? 7000 : 1800); snapAt(`${n}-${name.toLowerCase().replace(' ', '-')}`); check(`a swipe goes on to ${name}`, !!at(u2, name));
  // 1x0 (owner, 17 Dec: "…"): Dust's dots reach both the top quarter and the bottom quarter of the graph
  // area, not a thin band across the middle. The graph runs from the top of the screen to the dots (0 to .555, its middle .28): the two bands lie the same way from that middle, clear of
  // the page's words, and outside what a thin band would light. Bands counted from under the name had the middle as "top" and the cloud's thin tail as "bottom" (12 dots, 25 Dec).
  // And only once the cloud has crossed the page: it flows in with the music, on a slow emulator half of it was there (25 Dec)
  if (name === 'Dust') {
    const f = path.join(SHOTS, `${n}-dust.png`);
    // (27 Dec: the graph ends 26 dp over the foot of its own page, which is read from the screen, as the row under it has other lines on other days: with a fixed middle the cloud read
    // 22 dots over and 143 under, 52160507083. The two bands lie the same way from that middle)
    const page = at(u2, 'Dust'), DP = (+(/(\d+)\s*$/.exec(sh('wm density').trim())?.[1] ?? 420)) / 160, foot = page ? page.y2 - 26 * DP : 0;
    const look = () => JSON.parse(String(execFileSync('python', ['-I', '-c', `import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); W, H = im.size; F = float(sys.argv[2]) / H or .555
def lit(y0, y1, x0=0.2, x1=0.55): return sum(1 for y in range(int(y0*H), int(y1*H), 6) for x in range(int(W*x0), int(W*x1), 6) if sum(im.getpixel((x, y))) > 300)
m = F / 2
print(json.dumps([lit(m - .285 * F, m - .16 * F), lit(m + .16 * F, m + .285 * F), lit(0.19, F, 0.03, 0.2), round(F, 3), lit(0.12, 0.19), lit(0.365, 0.435)]))`, f, String(foot)])));
    let bands = look(); for (let i = 0; i < 12 && bands[2] < 10; i++) { await sleep(3000); snapAt(`${n}-dust`); bands = look(); }
    check('Dust: the cloud crosses the whole page', bands[2] >= 10, `lit dots at the left ${bands[2]}`);
    check('1x0: Dust fills the height of its space', bands[0] > 25 && bands[1] > 25, `lit dots top ${bands[0]}, bottom ${bands[1]}; the graph ends at ${bands[3]} of the screen; at the old fixed places ${bands[4]} and ${bands[5]}`);
    console.log(`NUMBER Dust: top ${bands[0]}, bottom ${bands[1]}, foot ${bands[3]}, old places ${bands[4]} and ${bands[5]}`);
  }
}
// 1z3 (owner, 17 Dec: "…"): all 13 graphs, the web's list, the last is Bit rate and one more swipe goes round
u2 = await swipeTo("Ribbons", 1800); check('all 17: after Bit rate it goes round to Ribbons', !!at(u2, 'Ribbons'));
key('KEYCODE_BACK'); await sleep(1500); u2 = await dumpSure(); check('Back returns to the wall', onWall(u2));
for (let i = 0; i < 3 && !tile(u2, 'Spectrum'); i++) { drag(540, 1250, 540, 800); await sleep(1200); u2 = await dumpSure(); }
tapNode(tile(u2, 'Spectrum') || { cx: 300, cy: 400 }); await sleep(2000); snapAt('8-spectrum'); u2 = await dumpSure();
{ const f = find(u2, 'Full screen'); check('it has a full screen button', !!f); if (f) { tapNode(f); await sleep(2000); snapAt('9-full'); key('KEYCODE_BACK'); await sleep(1200); } }
// (the graph's own page is back first, its Full screen button in sight: on a slow emulator the tap still met the full screen. And only the wall counts: the page's title is "Spectrum" too, so a
// tap that did nothing passed here and the switch was "not there" after it, 25 Dec)
for (let i = 0; i < 8 && !(at(u2 = await dumpSure(), 'Spectrum') && find(u2, 'Full screen')); i++) await sleep(1000);
check('Back closes the full screen', !!at(u2, 'Spectrum') && !!find(u2, 'Full screen'));
tapAt(540, 900); for (let i = 0; i < 5; i++) { await sleep(1500); if (onWall(u2 = await dumpSure())) break; } snapAt('9a-after-tap'); check('a tap returns to the wall', onWall(u2) && !at(u2, 'Spectrum'), u2.map(label).filter(Boolean).slice(0, 12).join(' | '));
{ const m = await toSwitch(), v = await dumpSure(), rate = v.find((x) => /^Bit rate, /.test(label(x))); snapAt('9b-switch'); check('the breathing cover is the last row, under Bit rate, on', !!m && /^Breathing cover, on\b/.test(label(m)) && !!rate && m.cy > rate.cy, m ? `${m.w}x${m.h} at ${m.cy}, Bit rate at ${rate?.cy}` : 'not there'); }

}

// 2h3 + 2h5 (owner, 18 Dec) at 360 and 320 dp wide: Home with a song playing (no dark band round the player bar), the wall's Bit rate a line across
// the row, its page's names clear of their bars, and Loudness with room at its sides. Shots for the eye; the checks are what a dump can prove.
if (does('narrow')) {
  // (narrower by its density, the screen's own size untouched)
  // FLACie closed whole before the screen or the text size changes: GitHub's emulator itself stopped each time the visualisers opened again in a FLACie that
  // had lived through a new screen size (part narrow, 51386312526); after a fresh start they open (part off, the same run)
  const restart = async (change) => {
    sh(`am force-stop ${PKG}`); await sleep(500); sh(change, { quiet: true }); await sleep(4000);
    sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(4000);
    if (!hideBtn(await dumpSure())) await playSong(0);
  };
  const openWall = async (W) => {
    const b = hideBtn(await dumpSure()); if (!b) return false;
    tapAt(Math.round(W * .35), b.cy); await waitUi(isNp, 8000, 700); await sleep(1500);
    const v = (await dumpSure()).find((x) => /^Visual/.test(label(x)) && x.cy > 1700); if (v) { tapNode(v); await sleep(2500); }
    return true;
  };
  for (const dp of DPS) {
    const W = 1080, px = W / dp;
    await restart(`wm density ${Math.round(px * 160)}`);
    tapNav('Home'); await sleep(2500); snapAt(`w${dp}-home`);
    const bar = !!hideBtn(await dumpSure()); check(`${dp}: the bar shows on Home`, bar); if (!bar) continue;
    await openWall(W);
    // 4d6: the breathing cover's switch is whole at the end of the wall, with big text too
    let u;
    for (const f of dp === 320 ? ['1.0', '1.3'] : ['1.0']) {
      if (f !== '1.0') { await restart(`settings put system font_scale ${f}`); await openWall(W); }
      const m = await toSwitch(); snapAt(`w${dp}-switch-${f}`);
      check(`${dp}, text ${f}: the breathing cover's switch is whole`, !!m && m.x1 >= 0 && m.x2 <= W && m.y1 >= 0 && m.h >= 40 * px, m ? `${m.x1}-${m.x2} of ${W}, ${m.y1}-${m.y2}` : 'not there');
      if (f !== '1.0') { await restart('settings put system font_scale 1.0'); await openWall(W); }
    }
    // the wall scrolls in its own part of the page, above the song's name: swiped there until Bit rate is in sight
    for (let i = 0; i < 20; i++) { const uu = await dumpSure(); if (uu.some((x) => /^Bit rate, /.test(label(x)) && x.cy < 1200)) break; drag(W / 2, 1130, W / 2, 480); await sleep(1200); }   // (from inside the wall: at 320 dp it ends at 1230 px, a finger put down at 1250 was on the song's name and moved nothing, 51441626163)
    u = await dumpSure(); snapAt(`w${dp}-wall`);
    const rate = u.find((x) => /^Bit rate, /.test(label(x)));
    check(`${dp}: Bit rate is a line across the wall`, !!rate && rate.h < 76 * px && rate.w > W * .8, rate ? `${rate.w}x${rate.h} of ${W}` : 'no Bit rate tile');
    if (rate) { tapNode(rate); await sleep(2000); u = await dumpSure(); snapAt(`w${dp}-bitrate`);
      const names = u.filter((x) => /^(MP3, low|MP3, high|CD, uncompressed|This file)$/.test(label(x)));
      const kb = u.filter((x) => /kbps$/.test(label(x)));
      check(`${dp}: Bit rate page names and numbers inside the screen`, names.length === 4 && [...names, ...kb].every((x) => x.x1 >= 0 && x.x2 <= W),
        [...names, ...kb].map((x) => `${label(x)}@${x.x1}-${x.x2}`).join(' '));
      drag(W * .8, 800, W * .2, 800); await sleep(1800); }
    // the wall again, then Loudness. The wall comes back at its top, so Loudness is further down (the walk swiped towards the top and never met it, 51392016922)
    key('KEYCODE_BACK'); await sleep(1500);
    for (let i = 0; i < 10 && !tile(await dumpSure(), 'Loudness'); i++) { drag(W / 2, 1150, W / 2, 750); await sleep(1200); }
    u = await dumpSure(); const loud = tile(u, 'Loudness');
    if (loud) { tapNode(loud); await sleep(2500); snapAt(`w${dp}-loudness`); }
    else snapAt(`w${dp}-no-loudness`);
    check(`${dp}: Loudness opens`, !!loud, loud ? '' : u.map(label).filter(Boolean).slice(0, 30).join(' | '));
    if (loud) { key('KEYCODE_BACK'); await sleep(1200); }
  }
  for (let i = 0; i < 3; i++) { const c = (await dumpSure()).find((x) => /Close Now Playing/.test(label(x))); if (!c) break; tapNode(c); await sleep(1500); }
  sh('wm density reset', { quiet: true }); await sleep(3000);
}
// 4d6, 4j4: no graph has a cover behind it; switched off it is still off after FLACie was closed (a kept choice), then on again
if (does('off')) {
  const wall = async () => {
    for (let i = 0; i < 3 && isNp(await dumpSure()); i++) { const c = (await dumpSure()).find((x) => /Close Now Playing/.test(label(x))); if (c) tapNode(c); else break; await sleep(1500); }
    const b = hideBtn(await dumpSure()); if (!b) return null;
    tapAt(420, b.cy); await waitUi(isNp, 8000, 700); await sleep(1500);
    const v = (await dumpSure()).find((x) => /^Visual/.test(label(x)) && x.cy > 1700); if (v) { tapNode(v); await sleep(2500); }
    return toSwitch();
  };
  let m = await wall(); if (m) { tapNode(m); await sleep(1200); m = breathing(await dumpSure()); }
  check('the breathing cover switches off', !!m && /^Breathing cover, off\b/.test(label(m)));
  for (let i = 0; i < 8 && !tile(await dumpSure(), 'Ribbons'); i++) { drag(540, 500, 540, 1150); await sleep(1000); }
  const r = tile(await dumpSure(), 'Ribbons'); if (r) { tapNode(r); await sleep(2500); } check('Ribbons opens, no cover behind it', !!at(await dumpSure(), 'Ribbons')); snapAt('10-ribbons-no-cover');
  await sleep(1500); sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(4000);
  if (!hideBtn(await dumpSure())) await playSong(0);
  m = await wall(); snapAt('11-still-off'); check('it is still off after FLACie was closed', !!m && /^Breathing cover, off\b/.test(label(m)));
  if (m) { tapNode(m); await sleep(1200); m = breathing(await dumpSure()); } check('and switches on again', !!m && /^Breathing cover, on\b/.test(label(m)));
}
done();
