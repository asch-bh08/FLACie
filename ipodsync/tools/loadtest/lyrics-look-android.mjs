// The lyrics look and Song info on the phone (owner, 9 Dec): plays a song, opens Now Playing, then Lyrics (shot) and Info (shots, the details
// and then the visualisers further down). Started by run-android.ps1 -Driver lyrics-look-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/lyrics-look');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '60'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`); await fetch(`${MOCK}/__lyrics?on=1${process.argv.includes('--words') ? '&words=' + encodeURIComponent(DEVICE_MOCK) : ''}`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`lyrics-look: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); await signIn(DEVICE_MOCK); check('signed in', true); let ui;   // (its own copy of the sign-in typed once and gave up on a busy emulator)
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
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

await playSong(0);
let u = await dumpSure();
const bar = hideBtn(u);
check('the bar shows', !!bar);
if (!bar) done();
// the emulator's screen reader finds little or nothing while a song plays: paused with its key, not by a button that has to be read first (23 Dec, 3z5)
const pause = async () => { for (let i = 0; i < 4 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };
// a slow emulator: the page is waited for, and the bar pressed again if that press was lost
for (let i = 0; i < 3; i++) { tapAt(300, bar.cy); u = await waitUi(isNp, 12000, 700); if (u) break; }
u ??= await dumpSure();
check('Now Playing opens', isNp(u));
// --fold: turn the screen into an open fold once Now Playing is up (signing in at fold size needs other taps)
if (process.argv.includes('--fold')) { sh('wm size 1840x2208'); process.on('exit', () => { try { sh('wm size reset'); } catch { } }); await sleep(3000); }
const tab = (name) => (dump() || []).find((x) => label(x) === name);
// the test songs move on every few seconds: shoot as soon as the lines are there, then pause so Song info holds still
const sung = (n) => n.some((x) => /city lights|heartbeat|almost home|night begin|good as this|never let it go|burning bright|in my head|neon sky|starts again/i.test(label(x)));
for (let i = 0; i < 3; i++) { const l = tab('Lyrics'); if (l) tapNode(l); u = await waitUi(sung, 12000, 300); if (u) break; }
shot(path.join(SHOTS, '1-lyrics.png'));
// (while the words move the screen reader may get no answer at all: the picture had them, 25 Dec. Held still, they are read)
if (!u || !sung(u)) { await pause(); u = await waitUi(sung, 15000, 700); }
check('lyrics show', !!u && sung(u), (u ?? []).map(label).filter(Boolean).slice(0, 8).join(' | '));
// --words (3t1): the account's FLACie Web says when each word is sung; a line half sung is shot while the song plays (a tap on the line starts it again)
if (process.argv.includes('--words')) {
  await sleep(5000); let shots = 0;
  for (const [n, re] of [['words', /^Nothing ever felt/], ['whole', /^Sing it loud/]]) {
    await pause(); let at = null;
    // (either way: the song may be past it)
    for (let i = 0; i < 12 && !at; i++) { at = (await dumpSure()).find((x) => re.test(label(x)) && x.cy > 400 && x.cy < 1500); if (!at) { sh(i < 7 ? 'input swipe 540 750 540 1100 300' : 'input swipe 540 1100 540 750 300'); await sleep(900); } }
    if (!at) { check(`the line to tap (${n})`, false, ((dump()) || []).map(label).filter(Boolean).slice(0, 12).join(' | ')); continue; }
    tapNode(at); if (mediaSession().state !== 3) key('KEYCODE_MEDIA_PLAY');
    await sleep(700); shot(path.join(SHOTS, `1w-${n}.png`)); shots++;
  }
  check('word times: shot', shots === 2);
}
await pause();
await sleep(1500); shot(path.join(SHOTS, '1b-lyrics-paused.png'));
// 1n7: the words use the whole card and fade at both its edges, as the web's (in by 8 %, out from 84 %): from the top, the first line is within a tenth of the card's height;
// scrolled on, nothing is bright in the outer 2 %, and at 70 to 84 % the words are as bright as in the middle.
// Measured over 32 px at a time: over the whole width the glow of the page behind counted as words (36 at an edge with none in it, 25 Dec)
{ const area = (n) => n.filter((x) => x.scrollable && x.h > 500 && n.some((y) => sung([y]) && y.cy > x.y1 && y.cy < x.y2)).sort((a, b) => a.h - b.h)[0];
  for (let i = 0; i < 7; i++) { const c = area(await dumpSure()); if (!c) break; sh(`input swipe ${c.cx} ${c.y1 + 150} ${c.cx} ${c.y2 - 60} 250`); await sleep(500); }
  let n = await dumpSure(), c = area(n); const first = c && n.filter((x) => x.text && x.cy > c.y1 && x.cy < c.y2 && x !== c).sort((a, b) => a.y1 - b.y1)[0];
  check('1n7: the first line stands within a tenth of the card', !!first && first.y1 - c.y1 <= c.h * .1, c && first ? `${first.y1 - c.y1} of ${c.h} px, "${label(first)}"` : 'no lines found');
  if (c) { sh(`input swipe ${c.cx} ${c.cy + 260} ${c.cx} ${c.cy - 100} 900`); await sleep(1500); const at = path.join(SHOTS, '1c-lyrics-edges.png'); shot(at);
    const r = spawnSync('python', ['-I', '-c', `import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('L'); x1, y1, x2, y2 = map(int, sys.argv[2:6]); h = y2 - y1
def words(y, w=32):
    p = im.crop((x1, y, x2, y + 1)).tobytes(); return max(max(p[i:i + w]) - min(p[i:i + w]) for i in range(0, len(p) - w + 1, w // 2))
row = [words(y) for y in range(y1, y2)]
part = lambda a, b: max(row[int(h * a):max(int(h * a) + 1, int(h * b))])
print(json.dumps(dict(top=part(0, .02), middle=part(.3, .6), low=part(.66, .84), foot=part(.98, 1))))`, at, c.x1, c.y1, c.x2, c.y2].map(String), { encoding: 'utf8', windowsHide: true });
    const p = JSON.parse(r.stdout || '{}'); check('1n7: the words fade at both edges and are whole down to 84 %', p.top < p.middle * .45 && p.foot < p.middle * .45 && p.low > p.middle * .5, `${r.stdout.trim()}${r.stderr.slice(-200)}`); } }
// owner, 15 Dec (1l6, F): one row of buttons at the foot on every page, the one you are on lit
{ const n = dump() || []; check('the foot buttons show on the lyrics', [/^Lyrics/, /^Visual/, /^(Song )?info/i].every((w) => n.some((x) => w.test(label(x)) || w.test(x.desc || ''))), n.filter((x) => x.cy > 1500).map((x) => label(x) || x.desc).filter(Boolean).slice(0, 14).join(' | ')); }
// Song info: the ⓘ slot in the row under the controls
{ const n = (dump() || []).find((x) => /Song info|^Info$/i.test(label(x)) || /Song info|^Info$/i.test(x.desc || '')); if (n) tapNode(n); else tapAt(540, 2220); }
await sleep(3500);
u = await dumpSure();
check('Song info shows the song first', u.some((x) => /^Title$/i.test(label(x))) || u.some((x) => /lossless|quality/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 14).join(' | '));
shot(path.join(SHOTS, '2-info.png'));
for (let k = 0; k < 6; k++) { sh('input swipe 540 1350 540 550 400'); await sleep(700); }   // inside the panel (lower down is the seek bar)
await sleep(1500);
u = await dumpSure();
// owner, 10 Dec: the visualisers have their own button; Song info is the details alone
check('Song info has no graphs', !u.some((x) => /^Spectrum$/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 10).join(' | '));
shot(path.join(SHOTS, '2b-info-end.png'));
{ const n = (dump() || []).find((x) => /^Visualisers$|^Visuals$/i.test(label(x)) || /^Visualisers$/i.test(x.desc || '')); if (n) tapNode(n); }
await sleep(3000);
u = await dumpSure();
check('the Visualisers button shows the graphs', u.some((x) => /^(Breathing cover|Ribbons|Round bars|Spectrum|Curve|Wave)/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 10).join(' | '));
shot(path.join(SHOTS, '3-visualisers.png'));
// 1n8: with a graph open, which is the whole page's ground, there is no band of another colour behind the clock or the gesture bar: each strip beside the page next to it
{ const g = u.find((x) => /^Ribbons/.test(label(x))); if (g) { tapNode(g); await sleep(2500); } const at = path.join(SHOTS, '4-graph.png'); shot(at);
  const r = spawnSync('python', ['-I', '-c', `import sys, json
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); w, h = im.size
def mean(y0, y1):
    px = sorted((im.getpixel((x, y)) for x in list(range(8, w // 5, 5)) + list(range(w - w // 5, w - 8, 5)) for y in range(y0, y1, 3)), key=sum)
    px = px[:len(px) * 3 // 4]   # (the clock, the signs and the handle are the brightest)
    return [round(sum(p[i] for p in px) / len(px)) for i in range(3)]
a, b, c, d = mean(6, 60), mean(66, 110), mean(h - 40, h - 6), mean(h - 96, h - 50)
print(json.dumps(dict(top=max(abs(p - q) for p, q in zip(a, b)), foot=max(abs(p - q) for p, q in zip(c, d)), seen=[a, b, c, d])))`, at], { encoding: 'utf8', windowsHide: true });
  const p = JSON.parse(r.stdout || '{}'); check('1n8: a graph open: no band behind the clock or the gesture bar', !!g && p.top < 14 && p.foot < 14, `${r.stdout.trim()}${r.stderr.slice(-200)}`); }
done();
