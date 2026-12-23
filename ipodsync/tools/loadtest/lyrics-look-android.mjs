// The lyrics look and Song info on the phone (owner, 9 Dec): plays a song, opens Now Playing, then Lyrics (shot) and Info (shots, the details
// and then the visualisers further down). Started by run-android.ps1 -Driver lyrics-look-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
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
const sung = (n) => n.some((x) => /city lights|heartbeat|almost home|night begin|good as this|never let it go/i.test(label(x)));
for (let i = 0; i < 3; i++) { const l = tab('Lyrics'); if (l) tapNode(l); u = await waitUi(sung, 12000, 300); if (u) break; }
shot(path.join(SHOTS, '1-lyrics.png'));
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
done();
