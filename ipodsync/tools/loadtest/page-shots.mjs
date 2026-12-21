// Pictures of the list pages (owner, 20 Dec, 3k4 / 3k5): an album, a song held on it (its row lit, its menu naming it), Liked songs, and the
// album again at 360 dp. Signs in and plays a song as np-fit-shots.mjs does.
//   run-android.ps1 -Apk <apk> -Driver page-shots.mjs   (shots in the run's -Shots folder)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8496)), SHOTS = arg('shots', '.');
setAdb(arg('adb', ''));
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const S = (n) => path.join(SHOTS, n + '.png');

const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);

requireEmulator(); await requireMock(MOCK);
// run-android.ps1 turns the emulator's animations off for steady timings; the app follows the phone's setting (Tweaks.motionOn), so they go back on
// before the app starts, and off again at the end for the next run
const anim = (v) => { for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} ${v}`, { quiet: true }); };
anim(1); process.on('exit', () => { try { anim(0); } catch { } });
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
tapAt(field.cx, field.cy); await sleep(600); typeText(DEVICE_MOCK); await sleep(600); key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Signing in'), 60000, 1500);
await sleep(4000);

// (from flight-shots.mjs) a song plays from the Songs list, then a tap on its row (the song playing) opens Now Playing and a
// screen recording catches the cover on its way there and back (flight.mp4 in the shots folder).
//   run-android.ps1 -Apk <apk> -Driver flight-shots.mjs   (shots in the run's -Shots folder)

// Now Playing must fit every screen with nothing to scroll (owner, 10 Nov: his dad had to scroll to reach the controls and the graph). Opens Now
// Playing, then at each size (a big-text phone, a small phone, on its side, a tablet, the unfolded Fold) takes a screenshot and checks the controls are
// inside the screen. Sizes and text scale go back to normal at the end.
//   run-android.ps1 -Apk <apk> -Driver np-fit-shots.mjs   (shots + np-fit.json in the run's -Shots folder)
let row = null;
for (let i = 0; i < 30 && !row; i++) {
  ui = dump();
  row = ui && ui.filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 500)[0];
  if (!row) { const ex = ui && (find(ui, 'Library', { minY: 1800 }) || find(ui, 'Explore', { minY: 1800 })); if (ex) tapNode(ex); await sleep(1500);
    const u2 = dump(); const songs = u2 && u2.find((n) => /^Songs$/.test(label(n)) && n.cy > 300); if (songs) tapNode(songs); await sleep(2000); }
}
if (!row) { console.log('no song row'); process.exit(1); }
tapAt(500, row.cy);
const tapLabel = async (re, minY = 300) => { const u = dump(); const n = u && u.find((x) => re.test(label(x)) && x.cy > minY); if (n) { tapNode(n); await sleep(2500); return true; } console.log('not found', String(re), 'in', (u || []).map(label).filter(Boolean).slice(0, 40).join(' | ')); return false; };
const albumPage = async (name) => {
  await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^Albums$/); await tapLabel(/Album \d+/, 600); await sleep(1500); shot(S(name));
};
await albumPage('page-album');
key('KEYCODE_BACK'); await sleep(1500);
await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^Artists$/, 0); await tapLabel(/Artist \d+/, 600); await sleep(1500); shot(S('page-artist'));
key('KEYCODE_BACK'); await sleep(1500);
// a song held in the Songs list: its row lit with a ring, its menu naming it
await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^Songs$/, 0); await sleep(1500);
{ const u = dump(); const r = u && u.filter((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1800)[2];
  if (r) { sh(`input swipe ${r.cx} ${r.cy} ${r.cx} ${r.cy} 900`); await sleep(1800); shot(S('page-songs-held')); key('KEYCODE_BACK'); await sleep(1200); } else console.log('held: no song row'); }
key('KEYCODE_BACK'); await sleep(1500); key('KEYCODE_BACK'); await sleep(1500);
await tapLabel(/^(Library|Explore)$/, 1800); await tapLabel(/^(Liked songs|Favou?rites)$/); await sleep(1500); shot(S('page-liked'));
key('KEYCODE_BACK'); await sleep(1500);
// a 360 dp phone (1080 px at 480 dpi)
sh('wm density 480'); await sleep(4000);
await albumPage('page-album-360');
sh('wm density reset'); sh('wm size reset');
console.log('done');
process.exit(0);
