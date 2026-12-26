// fit-android.mjs: the phone half of ipodsync/tools/fit/fit.mjs (owner, 20 Dec, 3e6: "…" that proves every screen fits).
// Walks Home, Search, Library, Settings and Now Playing at: the emulator's own size, a Galaxy S22 (1080 x 2340 at 480 dpi = 360 x 780 dp),
// the Fold open (2176 x 1812 at 420) and an S22 with bigger text (font scale 1.3). --every adds every 30 dp from 320 to 900 dp wide,
// --big the smallest phone (320 dp) with big text, 1.3 and 2.0; --shapes only the others: 320, tall, the Fold shut, a tablet, on its side.
// On each, from the screen reader's tree (uiautomator dump):
//   outside      a node with words or a tap reaches outside the screen
//   cut-off      a node's words end in "…" (Compose's own ellipsis keeps the full words in the tree, so only a literal "…" is seen here)
//   under-bar    a button or words under the mini player or the tabs that are not in a list (a list scrolls them clear)
//   small-tap    a tappable node under 36 x 36 dp
// One line per problem ("fit-android: <size> <screen>: <kind>: <what>") and a last "fit-android: N problems" line; pictures in --shots.
// The size, the density and the font scale are ALWAYS put back at the end, even on a failure.
// Run through the heavy-job queue (fit.mjs prints the command): run-android.ps1 -Driver fit-android.mjs -Label fit -Port 8297
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 ? argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)), SHOTS = arg('shots', 'C:/wt/android-shots/fit');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const EVERY = argv.includes('--every');
const t0 = Date.now();

// [name, size or null (the emulator's own), density or null, font scale]
const CONFIGS = [['emulator', null, null, 1], ['S22', '1080x2340', 480, 1], ['Fold-open', '2176x1812', 420, 1], ['S22-big-text', '1080x2340', 480, 1.3]];
// --big: the smallest phone with big and the biggest text (3t3)
// --shapes: the other shapes a phone comes in (3g6, 3r5, 26 Dec): the smallest at normal text, tall and narrow, the Fold shut, a tablet, a phone on its side
if (argv.includes('--shapes')) CONFIGS.splice(0, CONFIGS.length, ['320', '720x1280', 360, 1], ['tall', '1080x2640', 480, 1], ['Fold-shut', '1080x2520', 420, 1], ['tablet', '1600x2560', 320, 1], ['side', '2340x1080', 480, 1]);
if (argv.includes('--big')) CONFIGS.push(['320-big-text', '720x1280', 360, 1.3], ['320-biggest-text', '720x1280', 360, 2]);
if (EVERY) for (let dp = 320; dp <= 900; dp += 30) CONFIGS.push([`${dp}dp`, `${Math.round(dp * 420 / 160)}x2400`, 420, 1]);

const problems = [];
const say = (cfg, screen, kind, what) => { const l = `fit-android: ${cfg} ${screen}: ${kind}: ${what}`; if (!problems.includes(l)) { problems.push(l); console.log(l); } };
const reset = () => { sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); sh('settings put system font_scale 1.0', { quiet: true }); };
// (FAIL and PASS are what GitHub's run page shows of a walk; without them it said only that something was wrong)
const finish = (code) => { try { reset(); } catch { } for (const l of problems.slice(0, 12)) console.log('FAIL ' + l); if (!problems.length) console.log('PASS every screen fits'); console.log(`fit-android: ${problems.length} problems (${Math.round((Date.now() - t0) / 1000)} s)`); process.exit(code); };
process.on('uncaughtException', (e) => { console.log('fit-android: broke: ' + (e?.message || e)); problems.push('broke'); finish(1); });
process.on('SIGINT', () => finish(130));

const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--nopic', '0', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

requireEmulator(); await requireMock(MOCK); reset();
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// the emulator's own "keeps stopping" boxes are closed whenever seen (never one about FLACie)
const systemBox = (n) => { const b = n && n.find((x) => /keeps stopping/.test(label(x)) && !/FLACie/.test(label(x))); const c = b && find(n, 'Close app'); if (c) { tapNode(c); return true; } return false; };
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (systemBox(u)) { await sleep(800); continue; } if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
// the screen's size now, in px, and its density
const screen = () => {
  const s = sh('wm size', { quiet: true }), d = sh('wm density', { quiet: true });
  const m = /Override size: (\d+)x(\d+)/.exec(s) || /Physical size: (\d+)x(\d+)/.exec(s);
  const dd = /Override density: (\d+)/.exec(d) || /Physical density: (\d+)/.exec(d);
  return { W: Number(m[1]), H: Number(m[2]), dpi: Number(dd[1]) };
};
// the tab with this name: the lowest node with exactly these words (the tab bar at a phone's foot; the side rail on a big screen)
const tapNav = async (name) => {
  const u = await dumpSure();
  const n = u.filter((x) => label(x).toLowerCase() === name.toLowerCase() && x.w > 0).sort((a, b) => b.cy - a.cy || a.cx - b.cx)[0];
  if (n) { tapNode(n); return true; } return false;
};
// back out of Now Playing or a page until the tabs show
const toTabs = async () => { for (let i = 0; i < 4; i++) { const u = await dumpSure(); if (u.some((x) => label(x) === 'Library') && u.some((x) => label(x) === 'Settings')) return; key('KEYCODE_BACK'); await sleep(1200); } };

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => { systemBox(n); return has(n, 'Sign in with Jellyfin'); }, 120000, 2000);
if (!ui) { say('-', 'login', 'broke', 'no sign-in screen'); finish(1); }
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
if (!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500)) { say('-', 'login', 'broke', 'could not sign in'); finish(1); }
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a song playing, so the mini player is there: Library > Songs, the first row
await tapNav('Library'); await sleep(1800);
// (its tile is a scroll or two down)
for (let i = 0; i < 6; i++) { const chip = (await dumpSure()).find((n) => /^Songs$/.test(label(n)) && n.cy > 300 && n.cy < 2000); if (chip) { tapNode(chip); await sleep(2500); break; } sh('input swipe 540 1600 540 1000 400'); await sleep(1200); }
{ const u = await dumpSure(); const row = u.find((n) => /^Song \d+$/.test(label(n)) && n.cy > 500 && n.cy < 1900); if (row) { tapAt(500, row.cy); await sleep(3000); } else say('-', 'setup', 'broke', 'no song row to play'); }

/** The checks on one screen. */
async function look(cfg, name) {
  await sleep(1200);
  const u = await dumpSure(); const { W, H, dpi } = screen();
  shot(path.join(SHOTS, `${cfg}-${name}.png`));
  const dp = (px) => px * 160 / dpi;
  const words = (n) => label(n).replace(/\s+/g, ' ').trim().slice(0, 40);
  const lists = u.filter((n) => n.scrollable);
  const inList = (n) => lists.some((l) => n.x1 >= l.x1 && n.x2 <= l.x2 && n.y1 >= l.y1 && n.y2 <= l.y2 && l !== n);
  // the bars at the foot: the mini player (its "Open Now Playing" node) and the tab bar (the row of tab names)
  const mini = u.filter((n) => /Open Now Playing/.test(n.desc) && n.cy > H * 0.6).sort((a, b) => a.y1 - b.y1)[0];
  const tabs = u.filter((n) => ['home', 'search', 'library', 'settings'].includes(label(n).toLowerCase()) && n.cy > H * 0.75);
  const footTop = Math.min(mini ? mini.y1 : H, tabs.length ? Math.min(...tabs.map((t) => t.y1)) : H);
  // a node cut by the edge of its list (a row half scrolled out) is as small as the cut: not a small button
  // (or by the mini player's top, where a list ends)
  const cutByList = (n) => lists.some((l) => l !== n && n.x1 >= l.x1 - 1 && n.x2 <= l.x2 + 1 && (Math.abs(n.y1 - l.y1) <= 2 || Math.abs(n.y2 - l.y2) <= 2)) || Math.abs(n.y2 - footTop) <= 3
    // the first or last row's button, half scrolled away: the others of its kind in the list are whole (the open Fold's queue ends above its panel's edge, 26 Dec)
    || (/^More for /.test(words(n)) && ((k) => k.some((x) => x.w === n.w && dp(x.h) >= 43.5) && (k[0] === n || k.at(-1) === n))(u.filter((x) => x.clickable && x.h > 0 && Math.abs(x.x1 - n.x1) <= 2 && /^More for /.test(words(x))).sort((a, b) => a.y1 - b.y1)));
  for (const n of u) {
    if (n.w <= 0 || n.h <= 0) continue;
    const what = words(n);
    if (!what && !n.clickable) continue;
    if ((n.x1 < -1 || n.x2 > W + 1 || n.y2 > H + 1) && !inList(n)) say(cfg, name, 'outside', `"${what || n.cls.split('.').pop()}" at ${n.x1},${n.y1}-${n.x2},${n.y2} on a ${W}x${H} screen`);
    if (/…\s*$/.test(label(n))) say(cfg, name, 'cut-off', `"${what}" ends in "…"`);
    // (only named ones: an unnamed tappable node is a wrapper round named ones)
    if (what && n.clickable && (dp(n.w) < 35.5 || dp(n.h) < 35.5) && n.x2 > 0 && n.x1 < W && !cutByList(n)) say(cfg, name, 'small-tap', `"${what}" is ${Math.round(dp(n.w))}x${Math.round(dp(n.h))} dp`);
    // under the bars: starts above the mini player or the tabs and runs down under them, not in a list (a list scrolls it clear)
    if (name !== 'now-playing' && what && n.y1 < footTop - 2 && n.y2 > footTop + 2 && !inList(n) && n !== mini) say(cfg, name, 'under-bar', `"${what}" (${n.y1}-${n.y2}) runs under the ${mini && footTop === mini.y1 ? 'mini player' : 'tabs'} (${footTop})`);
  }
}

async function walk(cfg) {
  await toTabs();
  for (const t of ['Home', 'Search', 'Library', 'Settings']) {
    if (!await tapNav(t)) { say(cfg, t.toLowerCase(), 'broke', `no "${t}" tab at the foot`); continue; }
    await sleep(1500); await look(cfg, t.toLowerCase());
  }
  await tapNav('Home'); await sleep(1200);
  const u = await dumpSure(); const { H } = screen();
  const open = u.filter((x) => /Open Now Playing/.test(label(x)) && x.cy > H * 0.5).sort((a, b) => b.cy - a.cy)[0];
  if (!open) { say(cfg, 'now-playing', 'broke', 'no mini player to open it from'); return; }
  tapNode(open); await sleep(2500);
  { const v = await dumpSure(); const ok = v.find((x) => label(x) === 'OK' || label(x) === 'Got it'); if (ok) { tapNode(ok); await sleep(600); } }
  await look(cfg, 'now-playing');
  await toTabs();
}

try {
  for (const [cfg, size, density, font] of CONFIGS) {
    reset();
    if (size) sh(`wm size ${size}`); if (density) sh(`wm density ${density}`);
    if (font !== 1) sh(`settings put system font_scale ${font}`);
    await sleep(3500);
    console.log(`phone: ${cfg} (${JSON.stringify(screen())}, font ${font})`);
    await walk(cfg);
  }
} finally { reset(); }
finish(problems.length ? 1 : 0);
