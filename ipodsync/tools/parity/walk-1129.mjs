// 29 Nov walk, copied from the parity driver: the screens parity does not shoot, at the sizes given. Was: the emulator half of the parity check: run by run.mjs through tools/loadtest/run-android.ps1 (-Driver ..\parity\phone.mjs), which boots the AVD,
// installs the APK and passes --port --shots --adb (+ --sizes --screens via -Extra). Signs in to a fresh tools/loadtest/mock.mjs, seeds a playlist and
// favourites in the account's profile, then per size: `wm size` + `wm density 320`, every screen shot to <shots>/<size>-<screen>.png, and the
// layout flags read from uiautomator to <shots>/flags.json. Size and density are reset at the end (also on a crash).
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { requireEmulator, sh, adb, sleep, setAdb, dump, has, tapNode, tapAt, typeText, key, waitUi, label, shot } from '../loadtest/adbui.mjs';
import { requireMock } from '../loadtest/require-mock.mjs';
import { SIZES, SCREENS, pick } from './common.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb'));
const PORT = Number(arg('port', 8313)), SHOTS = arg('shots', path.join(here, '.shots'));
const sizes = pick(SIZES, arg('sizes', 'p360x780,p390x844,fold-inner,tab768x1024')).filter((s) => s.phone), screens = pick(SCREENS, arg('screens'));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, ACT = `${PKG}/com.ipodemu.ui.MainActivity`;
const log = (...a) => console.log(`[phone ${new Date().toTimeString().slice(0, 8)}]`, ...a);

// emulator-5554 and nothing else (run-android.ps1 and adbui already refuse a phone; this also refuses a second emulator)
requireEmulator();
{ const s = adb(['get-serialno']).trim(); if (s !== 'emulator-5554') { console.error('REFUSING: the target is ' + s + ', not emulator-5554'); process.exit(3); } }

const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '400'], { stdio: 'ignore', windowsHide: true });
// three-button navigation by default (--gestures for the swipe bar): Samsung's default Back/Home/Recents bar (the AVD uses gesture navigation, so a doubled inset never showed here)
const threeButton = !process.argv.includes('--gestures');   // three buttons unless asked: Samsung's default
const NAV3 = 'com.android.internal.systemui.navbar.threebutton', NAVG = 'com.android.internal.systemui.navbar.gestural';
const resetScreen = () => { try { sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); if (threeButton) sh(`cmd overlay enable-exclusive --category ${NAVG}`, { quiet: true }); } catch { } };
// (switching the bar restarts the AVD's launcher, which says it "keeps stopping": that dialog would cover the sign-in)
if (threeButton) { sh(`cmd overlay enable-exclusive --category ${NAV3}`); await sleep(5000); sh('am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS', { quiet: true }); }
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } resetScreen(); });
process.on('SIGINT', () => process.exit(130));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

// ---- sign in once (as look-1126.mjs does) ----
// (at a plain phone size whatever the AVD is: on a small square one the keyboard covers the address field)
sh("wm size 1080x2400"); sh("wm density 420"); await sleep(2000);
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${ACT}`, { quiet: true });
// the AVD's launcher crashes when the bar or the size changes and its "keeps stopping" box covers the app: close it whenever it shows
const clear = (n) => { const c = n && n.find((x) => label(x) === 'Close app'); if (c && has(n, 'keeps stopping')) { tapNode(c); return true; } return false; };
const waitClear = (fn, ms, every) => waitUi((n) => { if (clear(n)) return false; return fn(n); }, ms, every);
let ui = await waitClear((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
// the first-run screens at every walk size
for (const size of sizes) { sh(`wm size ${size.w * 2}x${size.h * 2}`); sh('wm density 320'); await sleep(3000); shot(path.join(SHOTS, `${size.id}-signin.png`)); }
sh('wm size 1080x2400'); sh('wm density 420'); await sleep(3000);
ui = await waitClear((n) => has(n, 'Sign in with Jellyfin'), 30000, 1000);
if (!ui) { shot(path.join(SHOTS, 'signin-failed.png')); console.log('no sign-in screen'); process.exit(1); }
tapNode(ui.find((n) => label(n).includes('Sign in with Jellyfin')));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
for (const size of sizes) { sh(`wm size ${size.w * 2}x${size.h * 2}`); sh('wm density 320'); await sleep(3000); shot(path.join(SHOTS, `${size.id}-signin-jellyfin.png`)); }
sh('wm size 1080x2400'); sh('wm density 420'); await sleep(3000);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 90000, 1500);
const field = ui.find((n) => /EditText/.test(n.cls)), addr = `http://10.0.2.2:${PORT}`;
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  // a few characters at a time: on a slow emulator one long `input text` loses or swaps characters ("8313" came out "3813")
  for (const part of addr.match(/.{1,4}/g)) { typeText(part); await sleep(350); }
  await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === addr)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(ui.find((n) => label(n).includes('Sign in with Quick Connect')));
if (!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500)) {
  shot(path.join(SHOTS, 'signin-failed.png')); console.log('sign-in failed'); process.exit(1);
}
await sleep(6000);
{ const u = dump(); const g = u && u.find((n) => label(n) === 'Got it'); if (g) { tapNode(g); await sleep(800); } }
log('signed in');

// ---- the layout flags, from uiautomator's tree (the flat dump() has no parents) ----
function tree() {
  const r = adb(['shell', 'uiautomator dump /sdcard/ui.xml'], { quiet: true, timeout: 40000 });
  if (!/dumped to/i.test(r)) return null;
  const xml = adb(['shell', 'cat /sdcard/ui.xml'], { quiet: true });
  // the last tree read, kept beside the shots (to find an unnamed node the flags name by its bounds)
  try { fs.writeFileSync(path.join(SHOTS, 'last-ui.xml'), xml); } catch { }
  const nodes = [], stack = [];
  for (const m of xml.matchAll(/<node\b([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === '</node>') { stack.pop(); continue; }
    const a = {}; for (const x of m[1].matchAll(/([\w:-]+)="([^"]*)"/g)) a[x[1]] = x[2];
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(a.bounds || ''); if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    const n = { cls: a.class || '', label: (a.text || a['content-desc'] || '').slice(0, 40), words: a.text || '', clickable: a.clickable === 'true', scrollable: a.scrollable === 'true', x1, y1, x2, y2, parent: stack.at(-1) ?? null, kids: [] };
    n.parent?.kids.push(n); nodes.push(n); if (m[2] !== '/') stack.push(n);
  }
  // a clickable Compose row has no words itself: its first labelled child names it
  const named = (n) => n.label || n.kids.map(named).find(Boolean) || '';
  for (const n of nodes) if (!n.label) n.label = named(n);
  return nodes;
}
const above = (n, f) => { for (let p = n.parent; p; p = p.parent) if (f(p)) return true; return false; };
// the screenshot, decoded (8-bit RGB/RGBA as screencap writes it; no npm package for one PNG)
function readPng(file) {
  try {
    const b = fs.readFileSync(file); let p = 8, w = 0, h = 0, ch = 4; const idat = [];
    while (p < b.length) {
      const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
      if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; if (d[8] !== 8 || d[12]) return null; }
      else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
      p += 12 + len;
    }
    const raw = zlib.inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h * ch), st = w * ch;
    for (let y = 0; y < h; y++) {
      const ft = raw[y * (st + 1)], src = raw.subarray(y * (st + 1) + 1, (y + 1) * (st + 1)), o = y * st;
      for (let x = 0; x < st; x++) {
        const a = x >= ch ? px[o + x - ch] : 0, up = y ? px[o - st + x] : 0, c = y && x >= ch ? px[o - st + x - ch] : 0;
        let pr = 0;
        if (ft === 4) { const q = a + up - c, pa = Math.abs(q - a), pb = Math.abs(q - up), pc = Math.abs(q - c); pr = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
        px[o + x] = (src[x] + [0, a, up, (a + up) >> 1, pr][ft]) & 255;
      }
    }
    return { w, h, ch, px };
  } catch { return null; }
}
// words that are not drawn (no edges where uiautomator puts them) are under something: the tab bar under the full-screen player is still in
// the tree, but hidden, not overlapped
const allKids = (k) => [k, ...k.kids.flatMap(allKids)];
function wordsShow(img, n) {
  const t = allKids(n).find((k) => k.words);
  if (!img || !t) return true;
  let edges = 0, all = 0;
  for (let y = Math.max(0, t.y1); y < Math.min(img.h, t.y2); y++) for (let x = Math.max(1, t.x1); x < Math.min(img.w, t.x2); x++) {
    const i = (y * img.w + x) * img.ch, j = i - img.ch; all++;
    if (Math.abs(img.px[i] - img.px[j]) + Math.abs(img.px[i + 1] - img.px[j + 1]) + Math.abs(img.px[i + 2] - img.px[j + 2]) > 60) edges++;
  }
  return !all || edges / all > 0.01;
}
function flagsFrom(nodes, W, H, img) {
  if (!nodes) return [{ kind: 'err', text: 'no uiautomator dump (screen busy)' }];
  const out = [], inScroller = (n) => above(n, (p) => p.scrollable);
  const scroller = (n) => { for (let p = n.parent; p; p = p.parent) if (p.scrollable) return p; return null; };
  const ctl = nodes.filter((n) => n.clickable && n.x2 - n.x1 > 2 && n.y2 - n.y1 > 2 && wordsShow(img, n));
  const off = ctl.filter((n) => !inScroller(n) && (n.x1 < -1 || n.x2 > W + 1 || n.y1 < -1 || n.y2 > H + 1));
  if (off.length) out.push({ kind: 'off', text: 'off screen: ' + [...new Set(off.map((n) => n.label || '(unnamed)'))].slice(0, 6).join(', ') });
  const over = [];
  for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) {
    const a = ctl[i], c = ctl[j];
    if (above(a, (p) => p === c) || above(c, (p) => p === a)) continue;
    // a row of a scrolling list passing under a fixed bar is not an overlap: only things in the same scroller (or both outside any) count
    if (scroller(a) !== scroller(c)) continue;
    const w = Math.min(a.x2, c.x2) - Math.max(a.x1, c.x1), h = Math.min(a.y2, c.y2) - Math.max(a.y1, c.y1);
    if (w <= 4 || h <= 4) continue;
    // one wholly on the other (a button on a card) is meant; half over each other is not
    const inside = (p, q) => p.x1 >= q.x1 - 2 && p.x2 <= q.x2 + 2 && p.y1 >= q.y1 - 2 && p.y2 <= q.y2 + 2;
    if (inside(a, c) || inside(c, a)) continue;
    // an unnamed one says what it is and where, so it can be found in the code
    const nm = (n) => n.label || `(unnamed ${n.cls.split('.').pop()} ${n.x1},${n.y1}-${n.x2},${n.y2})`;
    over.push(`${nm(a)} / ${nm(c)}`);
  }
  if (over.length) out.push({ kind: 'over', text: `overlapping (${over.length}): ` + over.slice(0, 4).join('; ') });
  // anything with words reaching past the sides outside a scrolling row: the screen is wider than the phone
  const wide = nodes.filter((n) => n.label && !inScroller(n) && (n.x1 < -1 || n.x2 > W + 1));
  if (wide.length) out.push({ kind: 'hscroll', text: 'wider than the screen: ' + [...new Set(wide.map((n) => n.label))].slice(0, 4).join(', ') });
  // alignment (owner, 1 Dec, on a cover 14 px left of centre and a short More slot: "silly things like this CANNOT HAPPEN AT ALL ANYWHERE"):
  //  - a wide control alone on its line (the cover) sits on the screen's middle;
  //  - a row whose sizes mirror (the play row: small, bigger, biggest, bigger, small) is centred on the screen;
  //  - a row of three or more near-equal controls (Lyrics / Info / More) comes out equal.
  const tol = Math.max(5, Math.round(W / 160)), mid = W / 2, ali = [];
  const onLine = (a, b) => Math.abs((a.y1 + a.y2) / 2 - (b.y1 + b.y2) / 2) < Math.min(a.y2 - a.y1, b.y2 - b.y1) / 3;
  const seen = new Set();
  for (const n of ctl) {
    // (a sideways-scrolling row, like the graph tabs, sizes its items to their words and is not judged)
    if (seen.has(n) || n.x1 < 0 || n.x2 > W || inScroller(n)) continue;
    // its row: the clickables on its line under the same parent
    const row = ctl.filter((k) => k.parent === n.parent && onLine(k, n) && k.x1 >= 0 && k.x2 <= W).sort((a, b) => a.x1 - b.x1);
    row.forEach((k) => seen.add(k));
    const L = row[0].x1, R = W - row.at(-1).x2, ws = row.map((k) => k.x2 - k.x1);
    if (row.length === 1) {
      // a text field starts after its box's icon: its box is what is centred, not the field (Find a setting, 2 Dec walk)
      if (/EditText/.test(n.cls)) continue;
      // (only one standing free of both edges: a wide button at the page margin is left-aligned on purpose)
      if (ws[0] > W * 0.4 && L > W * 0.05 && R > W * 0.05 && Math.abs((L - R) / 2) > tol) ali.push(`${n.label || '(unnamed)'} ${Math.round((L - R) / 2)} px off centre`);
      continue;
    }
    const mirrored = ws.every((w, i) => Math.abs(w - ws[ws.length - 1 - i]) <= tol);
    // (a pair tucked at one edge, like the mini player's Play | Next or the top bar's icons, is placed there, not centred)
    if (mirrored && (row.length >= 3 || Math.min(L, R) > W * 0.15) && L > tol && R > tol && Math.abs((L - R) / 2) > tol) ali.push(`row ${row.map((k) => k.label || '?').join(' | ')} ${Math.round((L - R) / 2)} px off centre`);
    // (only a row that fills the width shares it; chips sized to their words, left-aligned, are not meant equal)
    if (!mirrored && row.length >= 3 && R < W * 0.08 && L < W * 0.08 && Math.min(...ws) > Math.max(...ws) * 0.7) ali.push(`row ${row.map((k) => k.label || '?').join(' | ')} uneven (${ws.join(' / ')} px)`);
  }
  if (ali.length) out.push({ kind: 'align', text: `not aligned (${ali.length}): ` + ali.slice(0, 5).join('; ') });
  return out;
}

// the same playlist and favourites as the web gets (as look-1126.mjs seeds them)
async function seed() {
  const AUTH = { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' }, BASE = `http://10.0.2.2:${PORT}`;
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=60`, { headers: AUTH })).json()).Items;
  const song = (i) => ({ p: `${BASE}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: Array.from({ length: 6 }, (_, i) => ({ ...song(i + 20), w: Date.now() - i * 1000 })),
    playlists: [{ id: 'parity1', n: 'Late Night Drive', m: Date.now(), jf: null, tracks: Array.from({ length: 18 }, (_, i) => song(i + 2)) }] };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  log('seeded'); sh(`am force-stop ${PKG}`);
}

// ---- getting to each screen ----
let W = 1080, H = 2400;
const nodesNow = () => dump() || [];
const tab = async (name) => {
  const u = nodesNow(); const n = u.filter((x) => label(x).toLowerCase() === name.toLowerCase()).sort((a, b) => b.cy - a.cy || a.cx - b.cx)[0];
  if (!n) throw new Error(`no "${name}" tab`); tapNode(n); await sleep(2500);
};
const tapRe = async (re, minY = 0.12) => {
  for (let i = 0; i < 4; i++) {
    const n = nodesNow().find((x) => re.test(label(x)) && x.cy > H * minY && x.cy < H * 0.96 && x.w > 0);
    if (n) { tapNode(n); await sleep(2500); return; }
    // (from 58% up: at 375x667 70% is on the mini player, and a drag there opens Now Playing instead of scrolling)
    sh(`input swipe ${W / 2} ${H * 0.58} ${W / 2} ${H * 0.25} 400`); await sleep(1200);
  }
  // a "FLACie isn't responding" dialog in the way: keep Android's report of it (the main thread's stack), so the freeze can be fixed, not guessed
  if (nodesNow().some((x) => /isn.t responding/i.test(label(x)))) {
    const rep = sh('dumpsys dropbox --print data_app_anr', { quiet: true }) || '';
    fs.writeFileSync(path.join(SHOTS, `anr-${Date.now()}.txt`), rep); log('  ANR: the app froze; report saved to ' + SHOTS);
    throw new Error('ANR (app not responding) while looking for ' + re);
  }
  throw new Error('not found: ' + re);
};
const fresh = async () => {
  sh(`am force-stop ${PKG}`); sh(`am start -n ${ACT}`, { quiet: true });
  if (!await waitClear((n) => n.some((x) => /^library$/i.test(label(x))), 60000, 1500)) throw new Error('the app did not open');
  await sleep(1500);
  const g = nodesNow().find((n) => label(n) === 'Got it'); if (g) { tapNode(g); await sleep(800); }
};
const lib = async (re) => { await fresh(); await tab('Library'); await tapRe(re); };
// a list reopens where it was left (new PC, 1 Dec: Songs opened at the S's, its Filters row out of sight above): back to the top first
// Search's chip row (Overview, Songs ... Explore) runs off the right edge: slide it left so Explore is on screen
const chipRowLeft = async () => { const o = nodesNow().find((x) => label(x) === 'Overview'); if (o) { sh(`input swipe ${W * 0.9} ${o.cy} ${W * 0.1} ${o.cy} 300`); await sleep(900); } };
const toTop = async () => { for (let i = 0; i < 6; i++) { sh(`input swipe ${W / 2} ${H * 0.3} ${W / 2} ${H * 0.85} 120`); await sleep(250); } await sleep(900); };
const openNp = async () => {
  await lib(/^Songs$/); await tapRe(/^Song \d+$/, 0.25); await sleep(3500);
  const p = nodesNow().filter((x) => /^(Pause|Play)$/.test(label(x))).sort((a, b) => b.cy - a.cy)[0];
  if (!p) throw new Error('no mini bar');
  tapAt(Math.round(W * 0.3), p.cy); await sleep(3500);
};
const more = async () => { await openNp(); await tapRe(/^(More|More options)$/, 0.4); };
const steps = {
  'library-empty': async () => { await fresh(); await tab('Library'); },
  home: async () => { await fresh(); await tab('Home'); },
  // Home's infinity selector (mockup 23), scrolled into view (the admin's setup card sits above it on a fresh account)
  'home-infinity': async () => { await fresh(); await tab('Home'); await sleep(1500); for (let k = 0; k < 6; k++) { const hit = nodesNow().find((n) => /Quick picks and your playlists/.test(label(n))); if (hit && hit.y1 < 1100) break; adb(['shell', 'input swipe 540 1800 540 900 400'], { quiet: true }); await sleep(900); }
    // a freeze here is saved with its report (where the app was stuck)
    { await sleep(4000); const rep = adb(['shell', 'dumpsys dropbox --print data_app_anr'], { quiet: true, timeout: 60000 }) || ''; fs.writeFileSync(path.join(SHOTS, `anr-home-${Date.now()}.txt`), rep); log('  ANR reports so far saved (' + rep.length + ' bytes)'); } },
  // Library with the songs in (old bug 1: tiles cut at 360); library-empty is only shot before the seed
  library: async () => { await fresh(); await tab('Library'); await sleep(800); },
  // Search > Explore (the chip row under the empty search bar) with the Filters panel open (item 20: the web's one-tap chips), then with Lossless tapped on
  'library-filters': async () => { await fresh(); await tab('Search'); await chipRowLeft(); await tapRe(/^Explore$/, 0); await toTop(); await tapRe(/^Filters/, 0); await sleep(800); },
  'library-filters-on': async () => { await fresh(); await tab('Search'); await chipRowLeft(); await tapRe(/^Explore$/, 0); await toTop(); await tapRe(/^Filters/, 0); await tapRe(/^Lossless$/, 0); await sleep(1500); },
  // results for a word every mock song has: the Top result card, songs and the album shelf (owner, 29 Nov: wasted space)
  search: async () => { await fresh(); await tab('Search'); await sleep(800); try { await tapRe(/Songs, albums, artists/, 0); } catch { } typeText('song'); await sleep(2500); key('KEYCODE_BACK'); await sleep(800); },
  // the DJ button in Now Playing opens the DJ panel (item 18): a sheet with on/off and the DJ's settings
  'dj-panel': async () => { await openNp(); await tapRe(/^DJ (on|off) for this queue$/, 0.2); await sleep(1200); },
  'song-menu': async () => { await lib(/^Songs$/); await tapRe(/^More (options )?for Song \d+/, 0.2); },
  album: async () => { await lib(/^Albums$/); await tapRe(/Album \d+/, 0.25); },
  artist: async () => { await lib(/^Artists$/); await tapRe(/^Artist \d+$/, 0.25); },
  genre: async () => { await lib(/^Genres$/); await tapRe(/^Genre|Rock|Pop|Jazz|Electronic|Hip|Classical|Soul|Folk|Metal|Indie/, 0.25); },
  playlist: () => lib(/Late Night Drive/),
  favourites: () => lib(/^(Liked songs|Favourites)/),
  np: () => openNp(),
  'np-more': () => more(),
  'np-info': async () => { await openNp(); await tapRe(/^(Info|Song info)$/, 0.4); },
  // the seek line under Info, dragged from a fifth of the way to three quarters (owner, 30 Nov: the pager took the drag and turned the page)
  'np-info-seek': async () => {
    await openNp(); await tapRe(/^(Info|Song info)$/, 0.4);
    const n = nodesNow().find((x) => /^Seek/.test(label(x)) && x.w > 100);
    if (!n) throw new Error('no seek line');
    sh(`input swipe ${Math.round(n.x1 + n.w * 0.2)} ${n.cy} ${Math.round(n.x1 + n.w * 0.75)} ${n.cy} 700`); await sleep(1200);
    log(`  seek line after the drag: ${nodesNow().filter((x) => /^Seek|^\d+:\d\d$|Song info|Lyrics|Up next/.test(label(x))).map((x) => label(x)).join(' | ')}`);
  },
  'np-lyrics': async () => { await openNp(); await tapRe(/^Lyrics$/, 0.4); },
  graph: async () => { await openNp(); await tapRe(/^(Info|Song info)$/, 0.4); await tapRe(/^Full screen$/, 0); },
  devices: async () => { await more(); await tapRe(/^Devices$/, 0.2); },
  car: async () => { await more(); await tapRe(/^Car mode$/, 0.2); },
  settings: async () => { await fresh(); await tab('Settings'); },
  // 1 Dec: the phone halves of the web's new pages: Search with nothing typed (the big bar, recents), the account menu, Import music, the audio test
  'search-empty': async () => { await fresh(); await tab('Search'); await sleep(1200); },
  'account-menu': async () => { await fresh(); await tab('Home'); await tapRe(/^Account/, 0); await sleep(900); },
  import: async () => { await fresh(); await tab('Home'); await tapRe(/^Account/, 0); await sleep(900); await tapRe(/^Import music$/, 0); await sleep(1500); },
  'audio-test': async () => { await fresh(); await tab('Home'); await tapRe(/^Account/, 0); await sleep(900); await tapRe(/^Audio test$/, 0); await sleep(1200); await tapRe(/Test tunes/, 0); await sleep(800); },
  'settings-look': async () => { await fresh(); await tab('Settings'); await tapRe(/^Appearance$/, 0.1); },
  'ipod-home': async () => { await fresh(); await tab('Settings'); await tapRe(/^Appearance$/, 0.1); await tapRe(/^Mode/, 0.1); await tapRe(/^Classic$/, 0.2); await sleep(3000); },
};
const only = arg('screens') ? arg('screens').split(',') : null;
const ORDER = ['library-empty', 'SEED', 'home', 'home-infinity', 'search', 'song-menu', 'album', 'artist', 'genre', 'playlist', 'favourites', 'np', 'np-more', 'np-info', 'np-info-seek', 'np-lyrics', 'graph', 'devices', 'car', 'settings', 'settings-look', 'search-empty', 'account-menu', 'import', 'audio-test', 'library', 'library-filters', 'library-filters-on', 'dj-panel'];
const out = {};
// item 35 (owner, 30 Nov: "every page feels like a slightly different app"): one page frame. Each page's title position and its content's left
// edge are recorded; at the end the pages that differ from the usual at that size are listed (full-screen views have no page frame)
const NOT_PAGES = /^(np|graph|car|ipod|song-menu|dj-panel|signin|account-menu)/;
const frames = {};
function frameOf(nodes) {
  const top = H * 0.06, words = (nodes || []).filter((n) => n.words && n.y1 > top && n.x2 - n.x1 > 4);
  // the title: the tallest words near the top (the serif page title), not the first (the account button's letter); a title after a back arrow
  // starts further in on purpose, so only titles in the left fifth are compared
  const head = words.filter((n) => n.y1 < H * 0.2 && n.x1 < W * 0.2).sort((a, b) => (b.y2 - b.y1) - (a.y2 - a.y1))[0];
  // the content: what can be pressed between the header and the mini player (the floating mini player sits lower and has its own margin)
  const body = (nodes || []).filter((n) => n.clickable && n.y1 > H * 0.2 && n.y2 < H * 0.72 && n.x2 - n.x1 < W * 0.95);
  const left = body.length ? Math.min(...body.map((n) => n.x1)) : null;
  return { title: head ? [head.x1, head.y1] : null, left };
}
function frameReport() {
  const dp = (px) => Math.round(px / 2);   // density 320: 2 px a dp
  for (const [size, pages] of Object.entries(frames)) {
    const mode = (xs) => { const c = {}; for (const x of xs) if (x != null) c[x] = (c[x] || 0) + 1; return +Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
    const tx = mode(Object.values(pages).map((f) => f.title?.[0])), ty = mode(Object.values(pages).map((f) => f.title?.[1])), lx = mode(Object.values(pages).map((f) => f.left));
    const odd = [];
    for (const [id, f] of Object.entries(pages)) {
      const d = [];
      if (f.title && Math.abs(f.title[0] - tx) > 4) d.push(`title x ${dp(f.title[0])} dp (usual ${dp(tx)})`);
      if (f.title && Math.abs(f.title[1] - ty) > 4) d.push(`title y ${dp(f.title[1])} dp (usual ${dp(ty)})`);
      if (f.left != null && Math.abs(f.left - lx) > 4) d.push(`content left ${dp(f.left)} dp (usual ${dp(lx)})`);
      if (d.length) odd.push(`${id}: ${d.join(', ')}`);
    }
    log(`frame ${size}: ${odd.length ? odd.length + ' pages off the frame: ' + odd.join('; ') : 'every page on the frame'}`);
  }
  fs.writeFileSync(path.join(SHOTS, 'frames.json'), JSON.stringify(frames, null, 1));
}
const run = async (size, id) => {
  let error = null;
  try { await steps[id](); } catch (e) { error = String(e.message).split('\n')[0].slice(0, 120); }
  await sleep(800);
  const png = path.join(SHOTS, `${size.id}-${id}.png`); shot(png);
  const nodes = tree();
  const flags = flagsFrom(nodes, W, H, readPng(png));
  if (!error && !NOT_PAGES.test(id)) (frames[size.id] ||= {})[id] = frameOf(nodes);
  out[`${size.id}-${id}`] = { error, flags, labels: (nodes || []).filter((n) => n.label).map((n) => `${n.label} [${n.x1},${n.y1},${n.x2},${n.y2}]`).slice(0, 150) };
  fs.writeFileSync(path.join(SHOTS, 'walk.json'), JSON.stringify(out, null, 1));
  log(`  ${id}${error ? ' (' + error + ')' : ''}: ${flags.map((f) => f.kind + ' ' + f.text).join('; ') || 'ok'}`);
};
let seeded = false;
for (const size of sizes) {
  W = size.w * 2; H = size.h * 2;
  log(`size ${size.id}: wm size ${W}x${H}, density 320`);
  sh(`wm size ${W}x${H}`); sh('wm density 320'); await sleep(2500); clear(dump());
  const got = /Override size: (\d+)x(\d+)/.exec(sh('wm size', { quiet: true }));
  if (got) { W = +got[1]; H = +got[2]; if (W !== size.w * 2 || H !== size.h * 2) log(`  emulator gave ${W}x${H}`); }
  for (const id of ORDER) {
    if (id === 'SEED') { if (!seeded) { await seed(); seeded = true; } continue; }
    if (id === 'library-empty' && seeded) continue;
    // --screens shoots only those (it was read but never used, so a three-screen check walked all nineteen)
    if (only && !only.includes(id)) continue;
    await run(size, id);
  }
}
// the iPod skin last, at the first size: it should look exactly as before
if (!only || only.includes('ipod-home')) { const size = sizes[0]; W = size.w * 2; H = size.h * 2; sh(`wm size ${W}x${H}`); sh('wm density 320'); await sleep(2500); clear(dump());
  await run(size, 'ipod-home');
  key('KEYCODE_DPAD_CENTER'); await sleep(2500); shot(path.join(SHOTS, `${size.id}-ipod-next.png`)); }
frameReport();
resetScreen();
log('done');
process.exit(0);
