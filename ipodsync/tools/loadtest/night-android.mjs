// The four phone fixes of the night of 19-20 Dec, on the emulator, each with a check() line and screenshots in --shots:
//   3c5 the player bar sits on the page itself: no band of another colour round it, on every tab (pixels sampled beside, above and below the bar)
//   3c6 Home's background: the cover's colour at the top fading to the plain dark page further down, no cover picture behind the greeting
//   3c7 the song's More sheet opens at about half the screen with no row cut in half, grows to full when swiped up, and closes when dragged down
//   3d1 the account button opens its menu every time: five taps on each of Home, Search, Library, Devices and Settings, five opens each
// Started by run-android.ps1 -Driver night-android.mjs (its sign-in is smoke-android.mjs's, as moves-android.mjs).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, drag, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, keysAway, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)), SHOTS = arg('shots', 'C:/wt/android-shots/night');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`night: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

// pixels of a screenshot through Python's Pillow (the PC has it): [[r,g,b], ...] for each [x, y] asked
const PX = `import sys,json
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGB');pts=json.loads(sys.argv[2])
print(json.dumps([list(im.getpixel((max(0,min(im.width-1,x)),max(0,min(im.height-1,y))))) for x,y in pts]))`;
const pixels = (png, pts) => { try { return JSON.parse(execFileSync('python', ['-I', '-c', PX, png, JSON.stringify(pts.map(([x, y]) => [Math.round(x), Math.round(y)]))], { encoding: 'utf8' })); } catch (e) { console.log('pixels failed', String(e).slice(0, 200)); return pts.map(() => [0, 0, 0]); } };
const diff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const S = (n) => path.join(SHOTS, n + '.png');

requireEmulator(); await requireMock(MOCK);
const size = /(\d+)x(\d+)/.exec(sh('wm size') || '') || [0, 1080, 2400];
const W = Number(size[1]), H = Number(size[2]);
const dens = Number((/(\d+)\s*$/.exec((sh('wm density') || '').trim()) || [0, 420])[1]) / 160;
console.log(`screen ${W}x${H}, ${dens} px per dp`);

// (the shared sign-in: this walk's own left half an address in the box on a busy emulator, and nothing was walked, 1 Jan)
try { await signIn(DEVICE_MOCK); check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500)); }
catch (e) { check('signed in', false, e.message); shot(S('0-nologin')); done(); }
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= H - 300); if (n) { tapNode(n); return true; } return false; };
const go = async (name) => { for (let i = 0; i < 6; i++) { if (tapNav(name)) { await sleep(1500); return true; } await sleep(700); } check(`reached ${name}`, false); return false; };
const bar = (u) => u?.find((x) => /Open Now Playing$/.test(x.desc || '') && x.w > W * .6 && x.cy > H * .6);
async function playSong(nth) {
  await go('Library');
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < H - 500); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}
for (const n of [0, 1, 2]) await playSong(n);
key('KEYCODE_BACK'); await sleep(800);

// ---- 3c6: Home's background -------------------------------------------------------------------------------------------
await go('Home'); await sleep(3000); shot(S('3c6-home'));
{
  const u = await dumpSure(); const b = bar(u);
  // the right-hand edge, top to bottom: nothing is drawn there but the page's own background (a cover picture would show its detail here)
  const ys = []; for (let y = Math.round(H * .06); y < (b ? b.y1 - 20 : H * .7); y += Math.round(20 * dens)) ys.push(y);
  const col = pixels(S('3c6-home'), ys.map((y) => [W - 6, y]));
  const lum = (c) => (c[0] + c[1] + c[2]) / 3;
  const top = col[0], low = col[col.length - 1];
  console.log('3c6 right edge, top to bottom:', col.map((c) => c.join(',')).join(' | '));
  // a smooth fade: no step from one sample to the next bigger than a few levels (a picture has edges and detail)
  let worst = 0; for (let i = 1; i < col.length; i++) worst = Math.max(worst, diff(col[i], col[i - 1]));
  check('3c6: Home fades smoothly down its edge (no picture behind the greeting)', worst <= 14, `biggest step ${worst}`);
  const sat = (c) => Math.max(...c) - Math.min(...c);
  check('3c6: the top of Home has the cover\'s colour', sat(top) >= 12 || lum(top) >= 30, `top ${top}`);
  check('3c6: further down Home is the plain dark page', lum(low) <= 24 && sat(low) <= 10, `low ${low}`);
}

// ---- 3c5: the band round the player bar, on every tab ----------------------------------------------------------------
async function barBand(tab) {
  await go(tab); await sleep(2500);
  const u = await dumpSure(); const b = bar(u);
  if (!b) { check(`3c5 ${tab}: the player bar shows`, false); return; }
  const tabTop = Math.min(...u.filter((x) => x.cy >= H - 300 && /^(Home|Search|Library|Devices|Settings)$/.test(label(x))).map((x) => x.y1));
  shot(S(`3c5-${tab.toLowerCase()}`));
  const xL = Math.round(4 * dens);
  // the page well above the bar, at the left edge (nothing is drawn there), against the same edge beside the bar and in the gaps above and below it
  const ref = [xL, b.y1 - Math.round(60 * dens)];
  const pts = [ref, [xL, b.y1 - Math.round(3 * dens)], [xL, b.cy], [xL, b.y2 + Math.round(3 * dens)], [W / 2, b.y1 - Math.round(3 * dens)], [W / 2, Math.min(b.y2 + Math.round(4 * dens), tabTop - 3)], [W - xL, b.cy]];
  // (Home's colour fades down past the bar on a tall page, so far apart the page differs from itself: a band is a step, down the edge every 6 dp and across at the same height)
  const down = []; for (let y = ref[1]; y < Math.min(b.y2 + Math.round(4 * dens), tabTop - 3); y += Math.round(6 * dens)) down.push([xL, y]);
  const all = pixels(S(`3c5-${tab.toLowerCase()}`), [...pts, ...down, ...pts.slice(4).map(([, y]) => [xL, y])]);
  const px = all.slice(0, pts.length), edge = all.slice(pts.length, pts.length + down.length), left = all.slice(pts.length + down.length);
  const worst = Math.max(...edge.slice(1).map((c, i) => diff(c, edge[i])), ...left.map((c, i) => diff(c, px[4 + i])));
  check(`3c5 ${tab}: round the bar is the page itself (no band)`, worst <= 6, `biggest step ${worst}; page ${px[0]}, round the bar ${px.slice(1).map((c) => c.join(',')).join(' / ')}`);
}
for (const t of ['Home', 'Search', 'Library', 'Devices', 'Settings']) await barBand(t);

// ---- 3d1: the account button, five taps on each page -----------------------------------------------------------------
const accAt = {};
async function accountTaps(tab) {
  await go(tab); await sleep(2500);
  // (Library keeps the place it was left at, down at Songs; the account button is at its top: all the way, or half of it stands under the status bar, which takes the tap, 1 Jan)
  for (let i = 0; i < 4 && !(await dumpSure()).some((x) => /^Account/.test(x.desc || '') && x.cy > H * .07 && x.cy < H * .3); i++) { sh(`input swipe ${W / 2} ${Math.round(H * .35)} ${W / 2} ${Math.round(H * .75)} 200`); await sleep(1200); }
  let opens = 0, first = null;
  for (let i = 0; i < 5; i++) {
    const u = await dumpSure(); const acc = u.find((x) => /^Account/.test(x.desc || '') && x.cy < H * .3);
    if (!acc) { console.log(`3d1 ${tab}: no account button on try ${i + 1}`); continue; }
    if (!first) { first = acc; accAt[tab] = acc; }
    tapNode(acc); await sleep(1300);
    const v = await dumpSure();
    const open = has(v, 'Private session');
    if (open) opens++;
    if (i === 0) shot(S(`3d1-${tab.toLowerCase()}`));
    if (open) { key('KEYCODE_BACK'); await sleep(1300); }
  }
  check(`3d1 ${tab}: the account button opens its menu every time`, opens === 5, `${opens}/5 at ${first ? `${first.cx},${first.cy}` : '?'}`);
}
// (Settings has none: it is the page the button's menu leads to, ModernTopBar)
for (const t of ['Home', 'Search', 'Library', 'Devices']) await accountTaps(t);
// and on Library straight after arriving, while its rows are still rising in
{
  await go('Home'); await sleep(1500);
  let opens = 0;
  for (let i = 0; i < 5; i++) {
    const acc0 = accAt.Library;
    tapNav('Library'); await sleep(900);   // (GitHub's emulator is still changing pages after 350 ms; the real phone opened it 5 of 5 then, 28 Dec)
    if (acc0) tapAt(acc0.cx, acc0.cy); await sleep(1300);
    const v = await dumpSure(); if (has(v, 'Private session')) { opens++; key('KEYCODE_BACK'); await sleep(1300); }
    await go('Home');
  }
  check('3d1 Library: a tap just after arriving opens the menu too', opens === 5, `${opens}/5`);
}
// and on Library straight after flicking back up to the top (the list still settling): the owner had scrolled down to the playlists (3c9) first
// Every try begins at Library's top and counts only when the button was under the finger: on a slow emulator the flick can stop short, the tap then rightly opens the
// tile standing there (Offline music), and the tries after it pressed that page's account button, so 4/5 said nothing about Library (five runs, 1 Jan)
{
  const acc0 = accAt.Library;
  const atTop = (u) => has(u, 'Your library') && u.some((x) => /^Account/.test(x.desc || '') && Math.abs(x.cy - acc0.cy) < 30 && Math.abs(x.cx - acc0.cx) < 30);
  const toTop = async () => {
    for (let i = 0; i < 6; i++) { const u = await dumpSure(); if (atTop(u)) return true;
      if (has(u, 'Private session') || !has(u, 'Your library') && i === 1) { key('KEYCODE_BACK'); await sleep(1300); }
      await go('Library'); sh(`input swipe ${W / 2} ${Math.round(H * .35)} ${W / 2} ${Math.round(H * .75)} 200`); await sleep(1200); }
    return false;
  };
  let opens = 0, counted = 0; const short = [];
  for (let i = 0; i < 12 && counted < 5 && acc0; i++) {
    if (!(await toTop())) { short.push('not at the top'); continue; }
    sh(`input swipe ${W / 2} ${Math.round(H * .7)} ${W / 2} ${Math.round(H * .4)} 500`); await sleep(900);   // (slow enough not to fly on: the flick back is longer)
    sh(`input swipe ${W / 2} ${Math.round(H * .35)} ${W / 2} ${Math.round(H * .85)} 90`);
    tapAt(acc0.cx, acc0.cy); await sleep(1300);
    const v = await dumpSure(); const open = has(v, 'Private session');
    if (i === 0) shot(S('3d1-library-flick'));
    if (open) { opens++; counted++; key('KEYCODE_BACK'); await sleep(1300); }
    else if (atTop(v)) counted++;   // the button stood there and the tap did nothing: a miss
    else short.push(v.map((x) => x.text || x.desc).filter(Boolean).slice(0, 3).join(' / '));
  }
  check('3d1 Library: a tap as the list settles after a flick to the top opens the menu', counted === 5 && opens === 5, `${opens}/${counted}${short.length ? `; the flick stopped short: ${short.join(' | ')}` : ''}`);
}

// ---- 3c7: the song's More sheet opens half way, grows, closes ---------------------------------------------------------
await go('Home'); await sleep(1500);
{
  let u = await dumpSure(); const b = bar(u);
  if (b) { tapAt(Math.round(W * .4), b.cy); await sleep(3000); }
  u = await dumpSure();
  const more = u.filter((x) => /^More/.test(x.desc || '') || label(x) === 'More').sort((a, c) => c.cy - a.cy)[0];
  check('3c7: Now Playing has its More', !!more);
  if (more) {
    tapNode(more); await sleep(2000); shot(S('3c7-more-open'));
    u = await dumpSure();
    const isHandle = (x) => /close/i.test(`${x.desc || ''} ${label(x)}`) && x.w > W * .7 && x.h < 48 * dens;
    const handle = u.find(isHandle);
    const topY = handle ? handle.y1 : -1;
    check('3c7: More opens at about half the screen', handle && topY > H * .35 && topY < H * .62, `top at ${topY} of ${H} (${(topY / H).toFixed(2)})`);
    // no row cut in half: every row the sheet shows is whole (a clipped row reports only its visible part)
    const rows = u.filter((x) => x.clickable && x.y1 > topY && x.w > W * .7 && !isHandle(x));
    const cut = rows.filter((x) => x.h < 50 * dens);
    check('3c7: no row is cut off at its foot', rows.length >= 3 && cut.length === 0, `${rows.length} rows, cut: ${cut.map((x) => `${label(x) || x.desc}@${x.y1}-${x.y2}`).join(', ')}`);
    // swiped up on its rows it grows to its full height
    sh(`input swipe ${W / 2} ${Math.round(H * .88)} ${W / 2} ${Math.round(H * .30)} 700`); await sleep(1500); shot(S('3c7-more-grown'));
    u = await dumpSure();
    const h2 = u.find(isHandle);
    // (a short menu has its every row on show already: nothing to grow for)
    const whole = u.some((x) => /^More for this song/.test(label(x) || x.text || '') && x.y2 < H - 20);
    check('3c7: swiped up it grows to full height, or shows its last row', h2 && (h2.y1 < H * .22 || whole), `top at ${h2 ? h2.y1 : '?'} (${h2 ? (h2.y1 / H).toFixed(2) : '?'})`);
    // and dragged down by its handle it closes
    // (as events of its own: `input swipe` sends moves only for as long as its time lasts, counted from the press, and on a busy emulator the press alone can take
    // longer, so the app saw a press and a lift and no drag at all, 1 Jan)
    if (h2) { drag(W / 2, h2.cy, W / 2, H * .95); await sleep(1500); }
    u = await dumpSure(); shot(S('3c7-more-closed'));
    check('3c7: dragged down it closes', !u.some(isHandle));
  }
}
done();
