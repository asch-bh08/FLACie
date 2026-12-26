// The phone's motion (owner, 16 Dec, picks B and C, 1u3), on the emulator: Now Playing pulled down follows the finger into the bar, springs back when let
// go early and goes in when let go late; menus unroll from their button and roll back up. Run slowed down (6x), so each can be caught part way: the
// shots in --shots are the proof, the PASS/FAIL lines say where each ended up.
// Started by run-android.ps1 -Motion -Driver motion-android.mjs (its sign-in is signin-ui.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawn as spawnP, spawnSync } from 'node:child_process';
import { adb, requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs, onScreen } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/motion');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
// without ffmpeg the tab changes can't be counted: said at once, not as "0 frames" at the end (GitHub's machines had none, 23 Dec)
if (spawnSync('ffmpeg', ['-version']).status !== 0) { console.log('FAIL cannot measure: ffmpeg is not on this machine, nothing was walked'); process.exit(2); }
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`motion: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

await requireMock(MOCK); await signIn(DEVICE_MOCK); check('signed in', true);
await sleep(3000); await welcomeAway();

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
// the bar (its Next button at the bottom), and putting it away: a swipe off the screen (owner, 7 Dec: the ✕ became a swipe)
const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
// (0.7 s, as a hand carries it: in 0.14 s a machine that draws in software sees one or two moves before the finger is up, too short a way to count, and the
// bar rightly springs back)
const swipeAway = (b) => sh(`input swipe 250 ${b.cy} 1000 ${b.cy} 700`);
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

// Android reads no screen that never rests, and Now Playing moves while a song plays: the music rests for the look and goes on after it
// (26 Dec, run 51958169999: "it opens again" failed on GitHub's emulator, with nothing on the screen to say why)
const openedNow = async (ms) => { await sleep(1500); key('KEYCODE_MEDIA_PAUSE'); await sleep(1000); const on = !!await waitUi(isNp, ms, 700); const seen = on ? '' : onScreen(); key('KEYCODE_MEDIA_PLAY'); await sleep(500); return { on, seen }; };
const snapAt = (name) => shot(path.join(SHOTS, name + '.png'));
const finger = (what, x, y) => sh(`input motionevent ${what} ${x} ${y}`);
await playSong(0);
let bar = null; for (let i = 0; i < 8 && !(bar = hideBtn(await dumpSure())); i++) await sleep(1500);
check('the bar shows', !!bar); if (!bar) done();
tapAt(420, bar.cy); check('Now Playing opens', !!await waitUi(isNp, 8000, 700)); await sleep(1500);
{ const u = dump(); const ok = u && u.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(600); } }
snapAt('1-open');

// pulled a little, then let go: it follows, then springs back open
finger('DOWN', 540, 700); for (const y of [740, 800, 900, 1000]) finger('MOVE', 540, y);
await sleep(500); snapAt('2-pulled-a-little');
finger('MOVE', 540, 1001); finger('UP', 540, 1001); await sleep(2500);
check('let go early: still open', isNp(await dumpSure())); snapAt('3-sprung-back');

// pulled most of the way: squeezed toward the bar, the bar under it; let go, it is the bar
finger('DOWN', 540, 700); for (const y of [760, 900, 1100, 1300, 1500, 1700]) finger('MOVE', 540, y);
await sleep(500); snapAt('4-pulled-far');
for (const y of [1800, 1960, 2100]) finger('MOVE', 540, y); await sleep(400); snapAt('5-nearly-the-bar');
finger('MOVE', 540, 2101); finger('UP', 540, 2101); await sleep(2500);
{ const u = await dumpSure(); check('let go late: it is the bar', !isNp(u) && !!hideBtn(u)); snapAt('6-the-bar'); }
tapAt(420, bar.cy); { const { on, seen } = await openedNow(12000); check('it opens again', on, seen); } await sleep(1500); snapAt('7-open-again');
key('KEYCODE_BACK'); await sleep(2500);

// the bar tucked away: the chip is tapped open or pulled down into the bar, and Now Playing pulled down is the bar again (owner, 16 Dec, 1w1)
swipeAway(bar); await sleep(2500);
{ const u = await dumpSure(); const chip = cover(u);
  check('swiped away: the chip', !!chip && !hideBtn(u)); snapAt('7b-the-chip');
  if (chip) {
    // (owner, 17 Dec: "…", "…")
    finger('DOWN', chip.cx, chip.cy); for (const d of [40, 90, 150, 200]) { finger('MOVE', chip.cx, chip.cy + d); await sleep(120); }
    await sleep(400); snapAt('7c-chip-pulled-a-little'); finger('UP', chip.cx, chip.cy + 200); await sleep(1500);
    const v = await dumpSure(); check('the chip pulled a little springs back', !isNp(v) && !hideBtn(v) && !!cover(v));
    finger('DOWN', chip.cx, chip.cy); for (const d of [60, 200, 500, 800, 1100]) { finger('MOVE', chip.cx, chip.cy + d); await sleep(80); }
    snapAt('7c-chip-pulled-far'); finger('UP', chip.cx, chip.cy + 1100); await sleep(2000);
    const b2 = await dumpSure(); check('the chip pulled down is the bar again', !isNp(b2) && !!hideBtn(b2));
    swipeAway(bar); await sleep(2500);
    const c2 = cover(await dumpSure()) || chip; tapAt(c2.cx, c2.cy); { const { on, seen } = await openedNow(12000); check('a tap on the chip opens Now Playing', on, on ? '' : `chip at ${c2.cx},${c2.cy}, first at ${chip.cx},${chip.cy}; ${seen}`); } await sleep(1500);
    finger('DOWN', 540, 700); for (const y of [760, 900, 1100, 1300, 1500]) finger('MOVE', 540, y);
    await sleep(500); snapAt('7d-pulled-from-the-chip');
    for (const y of [1700, 1900, 2001]) finger('MOVE', 540, y); finger('UP', 540, 2001); await sleep(2500);
    const w = await dumpSure(); check('pulled down: the bar is back', !isNp(w) && !!hideBtn(w) && !cover(w)); snapAt('7e-the-bar-again');
  } }

// hold the bar: Shuffle, Repeat and Stop unroll up out of it (owner, 17 Dec, 1z1, mockup pick A; Stop for Mini player: 18 Dec, 2g3)
{ const b = hideBtn(await dumpSure()) || bar;
  const tile = (u, name) => u && u.find((x) => new RegExp('^' + name + ', ').test(x.desc || ''));
  sh(`input swipe 420 ${b.cy} 420 ${b.cy} 900`); await sleep(1500);
  let u = await dumpSure(); snapAt('10-held');
  check('held: Shuffle, Repeat and Stop', !!tile(u, 'Shuffle') && !!tile(u, 'Repeat') && !!tile(u, 'Stop'));
  check('held: Now Playing did not open', !isNp(u));
  const r = tile(u, 'Repeat');
  if (r) { const was = r.desc; tapNode(r); await sleep(1200); u = await dumpSure(); snapAt('11-repeat-tapped');
    check('Repeat changes and says so', !!tile(u, 'Repeat') && tile(u, 'Repeat').desc !== was, `${was} -> ${tile(u, 'Repeat') && tile(u, 'Repeat').desc}`); }
  tapAt(540, 400); await sleep(1500); u = await dumpSure();
  check('a tap outside closes it', !tile(u, 'Shuffle') && !!hideBtn(u));
  sh(`input swipe 420 ${b.cy} 420 ${b.cy} 900`); await sleep(1500); u = await dumpSure();
  const m = tile(u, 'Stop'); if (m) { tapNode(m); await sleep(2500); }
  u = await dumpSure(); snapAt('12-stopped');
  check('Stop ends the music: the bar goes, no chip either', !!m && !hideBtn(u) && !cover(u) && mediaSession().state !== 3, `state ${mediaSession().state}`); }

// menus, slowed down so they can be caught half out
sh('settings put global animator_duration_scale 10'); await sleep(1500);
const half = async (name, open) => { open(); await sleep(300); for (const k of ['a', 'b', 'c']) snapAt(`${name}-half-${k}`); await sleep(5500); snapAt(name + '-out'); key('KEYCODE_BACK'); await sleep(900); snapAt(name + '-rolling-up'); await sleep(3500); };
{ const u = await dumpSure(); const more = u.find((x) => /^More/.test(x.desc || '') && x.cy > 700 && x.cy < 1900);
  check('a song has a More', !!more); if (more) await half('8-song-menu', () => tapNode(more)); }
tapNav('Home'); await sleep(4000);
{ const u = await dumpSure(); const acc = u.find((x) => /^Account: /.test(x.desc || ''));
  check('the account button', !!acc); if (acc) await half('9-account-menu', () => tapNode(acc)); }
sh('settings put global animator_duration_scale 1'); await sleep(800);
check('the menu closed', !has(await dumpSure(), 'Sign out'));

// changing tabs slides the pages past each other (pick 3A) with battery saver on too (owner, 18 Dec at 23% battery: "…"): battery saver used to switch every move off. Proof: a screen recording of Home -> Library -> Home, counted frame by frame.
async function tabFrames(name, from, to) {
  tapNav(from); await sleep(2500);
  sh(`rm -f /sdcard/${name}.mp4`, { quiet: true });
  // the tab found before the recording starts (a screen read takes seconds)
  const tab = (await dumpSure()).find((x) => label(x).toLowerCase() === to.toLowerCase() && x.cy >= 2000);
  // the recorder kept attached to its own adb (started in the background of a shell, it died with that shell after half a second)
  const rec = spawnP(arg('adb', '') || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
    ['shell', 'screenrecord', '--time-limit', '5', '--bit-rate', '8000000', `/sdcard/${name}.mp4`], { stdio: 'ignore', windowsHide: true });
  await sleep(1000);
  const tapped = !!tab; if (tab) tapNode(tab);
  await new Promise((r) => { rec.on('exit', r); setTimeout(r, 7000); }); await sleep(800);
  if (!tapped) return -2;
  const mp4 = path.join(SHOTS, name + '.mp4'); try { fs.rmSync(mp4, { force: true }); } catch { }
  adb(['pull', `/sdcard/${name}.mp4`, mp4], { quiet: true, timeout: 60000 });
  if (!fs.existsSync(mp4)) return -1;
  // frames that differ from the one before by more than a little: a page that slides gives many, a page that just appears gives one or two
  const r = spawnSync('ffmpeg', ['-hide_banner', '-i', mp4, '-vf', "select='gt(scene,0.004)',showinfo", '-f', 'null', '-'], { encoding: 'utf8' });
  const out = String(r.stderr || '') + String(r.stdout || '');
  const frames = path.join(SHOTS, name); fs.mkdirSync(frames, { recursive: true });
  try { execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', mp4, '-vf', 'fps=10,scale=360:-1', path.join(frames, 'f%02d.png')]); } catch { }
  return (out.match(/Parsed_showinfo.*n:\s*\d+/g) || []).length;
}
{
  const n0 = await tabFrames('tabs-normal', 'Home', 'Library');
  sh('cmd power set-mode 1', { quiet: true }); sh('settings put global low_power 1', { quiet: true }); await sleep(1000);
  // FLACie reads battery saver as it comes back on screen
  key('KEYCODE_HOME'); await sleep(1200); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500);
  const n1 = await tabFrames('tabs-battery-saver', 'Library', 'Home');
  sh('cmd power set-mode 0', { quiet: true }); sh('settings put global low_power 0', { quiet: true });
  check('changing tabs moves (frames that change; a jump is 1)', n0 >= 3, `${n0} frames`);
  check('...and still moves with battery saver on', n1 >= 3, `${n1} frames`);
}
done();
