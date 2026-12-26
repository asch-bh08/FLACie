// Scroll smoothness, page by page (owner, 20 Dec, 3g0/3g1: "…"): signs in to the mock library,
// opens each scrolling page, flings it up and down for a while in one on-device loop and reads the frame times from `dumpsys gfxinfo`.
// Started by run-android.ps1 -Driver scroll-android.mjs (through heavy.ps1). One line per page:  scroll: <page> frames=N janky=P% p90=Xms p99=Yms
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, drag } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/scroll'), SECONDS = Number(arg('seconds', 14));
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const out = {};

const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const tapLabel = async (re, below = 150) => { const u = dump() || []; const n = u.find((x) => re.test(label(x)) && x.cy > below && x.cy < 2050); if (n) { tapNode(n); await sleep(2200); return true; } return false; };

// flings the page: six quick swipes up then six down, over and over, in one shell loop so adb's own delay does not space them out
function fling(name) {
  sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
  sh(`end=$(( $(date +%s) + ${SECONDS} )); while [ $(date +%s) -lt $end ]; do for i in 1 2 3 4 5 6; do input swipe 540 1750 540 750 90; done; for i in 1 2 3 4 5 6; do input swipe 540 750 540 1750 90; done; done`, { timeout: (SECONDS + 60) * 1000 });
  const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }) || '';
  const num = (re) => Number(re.exec(g)?.[1] ?? NaN);
  const r = { frames: num(/Total frames rendered:\s*(\d+)/), janky: Number(/Janky frames:\s*\d+\s*\(([\d.]+)%\)/.exec(g)?.[1] ?? NaN),
    p50: num(/50th percentile:\s*(\d+)ms/), p90: num(/90th percentile:\s*(\d+)ms/), p95: num(/95th percentile:\s*(\d+)ms/), p99: num(/99th percentile:\s*(\d+)ms/),
    slowUi: num(/Number Slow UI thread:\s*(\d+)/), slowDraw: num(/Number Slow issue draw commands:\s*(\d+)/) };
  out[name] = r;
  shot(path.join(SHOTS, `${name}.png`));
  console.log(`scroll: ${name} frames=${r.frames} janky=${r.janky}% p50=${r.p50}ms p90=${r.p90}ms p95=${r.p95}ms p99=${r.p99}ms slowUi=${r.slowUi} slowDraw=${r.slowDraw}`);
}
const missed = (name) => { out[name] = null; shot(path.join(SHOTS, `${name}-missed.png`)); console.log(`scroll: ${name} NOT REACHED  (${(dump() || []).map(label).filter(Boolean).slice(0, 10).join(' | ')})`); };

requireEmulator();
// a library started by hand is used as it is; else one of its own, so it runs as a walk too: page-android.mjs --run scroll-android.mjs --old <release>
const up = async () => { try { return (await fetch(`${MOCK}/System/Info/Public`)).ok; } catch { return false; } };
if (!await up()) {
  const mock = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '2000', '--streamms', '1500', '--covers', '--played', '30'], { stdio: 'ignore', windowsHide: true });
  process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
  for (let i = 0; i < 100 && !await up(); i++) await sleep(200);
}
await requireMock(MOCK);
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { console.log('scroll: no login screen'); process.exit(1); }
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
// the library syncs: wait for the songs to be in, so every page has its rows
await sleep(25000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a warm-up fling first, so the first page measured does not pay for the app's first frames
tapNav('Home'); await sleep(3000); fling('warmup');
tapNav('Home'); await sleep(3000); fling('home');

// a shelf's button may stand below the first screen (Songs is at the foot of the Library since 3r8): down until it is there
// On a machine that draws a frame a second a swipe can land as a tap on a song: Now Playing opens and hid every page after it ("NOT REACHED", 26 Dec), so it is closed first
const closePlayer = async () => { for (let i = 0; i < 4; i++) { const n = (dump() || []).find((x) => /^Close Now Playing$/.test(label(x))); if (!n) return; tapNode(n); await sleep(2500); } };
const library = async (chip) => { await closePlayer(); tapNav('Library'); await sleep(2000); const re = new RegExp(`^${chip}$`); for (let i = 0; i < 14; i++) { if (await tapLabel(re)) return true; drag(500, 1600, 500, 900); await sleep(600); } return false; };
if (await library('Songs')) fling('songs'); else missed('songs');
if (await library('Albums')) { fling('albums'); key('KEYCODE_BACK'); await sleep(1500); } else missed('albums');
if (await library('Albums') && await tapLabel(/^Album \d+/, 300)) fling('album-page'); else missed('album-page');
if (await library('Artists')) fling('artists'); else missed('artists');
if (await library('Playlists') && await tapLabel(/playlist|Playlist|Mix|Favourites|Liked/, 400)) fling('playlist-page'); else missed('playlist-page');

await closePlayer(); tapNav('Search'); await sleep(2000);
{ const u = dump() || []; const f = u.find((x) => /EditText/.test(x.cls)); if (f) { tapAt(f.cx, f.cy); await sleep(600); typeText('song'); await sleep(3500); key('KEYCODE_BACK'); await sleep(1200); fling('search'); } else missed('search'); }

await closePlayer();
if (tapNav('Radio') || await tapLabel(/^Radio$/)) { await sleep(2500); fling('radio'); } else { tapNav('Home'); await sleep(1500); if (await tapLabel(/^Radio$/)) fling('radio'); else missed('radio'); }

// Now Playing with its Info: play the first song, open the player, then the Info tab
if (await library('Songs')) {
  const u = dump() || []; const row = u.find((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900);
  if (row) { tapNode(row); await sleep(4000); tapNode(row); await sleep(3500); }
  await tapLabel(/^Info$/, 200);
  fling('nowplaying-info');
} else missed('nowplaying-info');

fs.writeFileSync(arg('out', path.join(SHOTS, 'scroll.json')), JSON.stringify(out, null, 1));
console.log('scroll: done');
process.exit(0);
