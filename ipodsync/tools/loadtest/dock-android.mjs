// The mini bar's ✕ and the song's chip at the top (owner, 7 Dec), on the emulator: ✕ folds the bar into the chip by the account button, all five tabs
// stay, a tap opens Now Playing, a hold pauses, scrolled it stays at the top right, another song picked brings the bar back. Prints PASS/FAIL lines and a total; shots in --shots.
// Started by run-android.ps1 -Driver dock-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, keysAway, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/dock');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`dock: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
await keysAway(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
// the bar (its Next button at the bottom), and putting it away: a swipe off the screen (owner, 7 Dec: the ✕ became a swipe)
const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
// (450 ms: at 140 GitHub's emulator passed one or two moves on, the bar had come a quarter of the way and sprang back, as it should; the film shows it, 28 Dec)
const swipeAway = (b) => sh(`input swipe 250 ${b.cy} 1000 ${b.cy} 450`);
async function playSong(nth) {
  // (paused first: the chip's rolling name kept the screen from ever coming to rest, so on a slow machine no row was read, nothing was tapped and the queue just went on by itself; 28 Dec)
  for (let i = 0; i < 4 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); }
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; }
    // (the songs stand lower on the page since Select is on it: three rows were in sight, the fourth was waited for and nothing was pressed, 30 Dec)
    if (rows.length && i % 2) sh('input swipe 540 1500 540 1100 500'); await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

await playSong(0);
let u = await dumpSure();
check('the bar shows', !!hideBtn(u));
shot(path.join(SHOTS, '1-bar.png'));
if (!hideBtn(u)) done();
swipeAway(hideBtn(u)); await sleep(1500);
u = await dumpSure();
check('a swipe sideways puts the bar away', !hideBtn(u));
const c = cover(u);
check('swiped: the song is a chip at the top', !!c && c.cy < 500, c ? `at y ${c.cy}` : 'none');
check('swiped: all five tabs stay (Devices too)', (u || []).some((x) => label(x).toLowerCase() === 'devices' && x.cy >= 2000));
shot(path.join(SHOTS, '2-chip.png'));
if (!c) done();
await sleep(1200);   // (the chip pops in: tapped mid-animation the tap can miss)
tapAt(c.cx, c.cy);
check('a tap on the chip opens Now Playing', !!await waitUi((n) => isNp(n), 6000, 700));
key('KEYCODE_BACK'); await sleep(2000);
const c2 = cover(await dumpSure()) || c;
// held, the chip grows its own menu (owner, 18 Dec, 2g3/2g7/2g9): the song, then Pause, Shuffle, Repeat, Stop; Pause pauses
sh(`input swipe ${c2.cx} ${c2.cy} ${c2.cx} ${c2.cy} 1500`); await sleep(1500);
{ const m = await dumpSure(); shot(path.join(SHOTS, '2b-chip-menu.png'));
  const want = ['Pause', 'Shuffle, Off', 'Stop, Stop playing'];
  check('holding the chip grows its menu: Pause, Shuffle, Repeat, Stop', has(m, 'Song menu') && want.every((w) => m.some((x) => label(x) === w)) && m.some((x) => /^Repeat, /.test(label(x))), m.map(label).filter(Boolean).slice(0, 30).join(' | '));
  const box = m.find((x) => label(x) === 'Song menu');
  check('the menu is an even square, 16 dp clear of the edge', !!box && Math.abs(box.w - box.h) < box.w * 0.1 && box.x2 <= 1080 - 16 * 2.6, box ? `${box.x1},${box.y1} ${box.w}x${box.h}` : 'none');
  const p = m.find((x) => label(x) === 'Pause'); if (p) tapNode(p); await sleep(1500);
  check('its Pause pauses', mediaSession().state === 2, `state ${mediaSession().state}`);
  const pl = (await dumpSure()).find((x) => label(x) === 'Play'); if (pl) tapNode(pl); await sleep(1500);
  key('KEYCODE_BACK'); await sleep(1200); }
// scrolled: the header's chip goes up with the page, the pinned one stays at the top right
sh('input swipe 540 1700 540 500 300'); await sleep(1500);
u = await dumpSure();
const pin = cover(u);
check('scrolled: the chip stays at the top', !!pin && pin.cy < 400, pin ? `at ${pin.cx},${pin.cy}` : 'none');
shot(path.join(SHOTS, '3-scrolled.png'));
const wasOn = mediaSession().description; await playSong(3); const isOn = mediaSession().description;
// (read when the screen stands still: with the song playing one look often came back empty, and nothing on it was taken for no bar; 30 Dec)
key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); u = await dumpSure();
check('another song picked brings the bar back', isOn !== wasOn && !!hideBtn(u) && !cover(u), `${wasOn} -> ${isOn}, ${u ? (hideBtn(u) ? 'bar' : 'no bar') + (cover(u) ? ', chip' : '') : 'the screen could not be read'}`);
shot(path.join(SHOTS, '4-back.png'));
// the Home dial (owner, 7 Dec: "…"): a finger down the ring's right side turns it like a
// wheel (the page doesn't scroll); after songs have played, so Home has Quick picks, the middle follows
{
  // Home works out Quick picks as the app starts: started again now that songs have played, so the dial has them
  sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(8000);
  tapNav('Home'); await sleep(2500);
  // (the middle cover's description is "Play …"; Home may need a little scroll to bring the dial into view)
  // (only where there is a half circle, known by its Playlists or Quick picks: a song alone in the middle is a Play cover too, and nothing stands beside it to slide to; 28 Dec)
  const findMid = (v) => !v.some((x) => /^(Playlists|Quick picks|Your playlists)$/.test(label(x))) ? undefined : v.find((x) => /^Play /.test(x.desc || '') && x.w > 200 && x.cy > 400 && x.cy < 1800);
  let h = await dumpSure();
  // (the setup guide hides the dial until its Done, at the guide's foot: down to it, Done, back up to the top of Home)
  sh('wm size reset', { quiet: true }); await sleep(1500); h = await dumpSure();
  for (let i = 0; i < 5; i++) {
    const d = h.find((x) => label(x) === 'Done');
    if (d) { tapNode(d); await sleep(1500); break; }
    sh('input swipe 540 1600 540 900 300'); await sleep(900); h = await dumpSure();
  }
  for (let i = 0; i < 5; i++) { sh('input swipe 540 700 540 1700 200'); await sleep(500); }
  await sleep(1200); h = await dumpSure();
  shot(path.join(SHOTS, '0-home-top.png'));
  console.log('HOME-TOP', h.filter((x) => x.desc || x.text).map((x) => `${x.desc || x.text}@${x.cx},${x.cy},w${x.w}`).slice(0, 40).join(' | '));
  let mid = findMid(h);
  for (let i = 0; i < 3 && !mid; i++) { sh('input swipe 540 1500 540 1100 300'); await sleep(1000); h = await dumpSure(); mid = findMid(h); }
  if (mid) {
    const before = mid.desc;
    sh(`input swipe ${mid.cx + 100} ${mid.cy} ${mid.cx - 280} ${mid.cy} 900`); await sleep(1800);
    h = await dumpSure();
    const after = findMid(h) || {};
    check('dial: a sideways drag slides it, the middle follows', !!after.cy && after.desc !== before, `${before} -> ${after.desc}`);
    check('dial: ...and the page did not scroll', !!after.cy && Math.abs(after.cy - mid.cy) < 40, `${mid.cy} -> ${after.cy}`);
    shot(path.join(SHOTS, '0-dial.png'));
  } else { shot(path.join(SHOTS, '0-dial-missing.png')); console.log('dial: none on this Home (no playlists here; dial-android.mjs tests it): ' + h.filter((x) => x.desc).map((x) => x.desc).slice(0, 12).join(' | ')); }
}

// the bar at three phone widths: the ✕ at the left, previous / play / next at the right, the title never cut (owner, 7 Dec)
{
  const dens = Number((/(\d+)/.exec(sh('wm density', { quiet: true }) || '') || [0, 420])[1]);
  for (const dp of [412, 360, 320]) {
    sh(`wm size ${Math.round(dp * dens / 160)}x2400`, { quiet: true }); await sleep(2500);
    const v = await dumpSure();
    const prev = v.some((x) => label(x) === 'Previous' && x.cy > 1500), play = v.some((x) => /^(Pause|Play)$/.test(label(x)) && x.cy > 1500), nx = v.some((x) => label(x) === 'Next' && x.cy > 1500);
    check(`${dp} dp: play and next on the bar${dp >= 360 ? ', previous too' : ''}`, play && nx && (dp < 360 || prev), `prev ${prev} play ${play} next ${nx}`);
    shot(path.join(SHOTS, `5-bar-${dp}.png`));
  }
  sh('wm size reset', { quiet: true });
}
done();
