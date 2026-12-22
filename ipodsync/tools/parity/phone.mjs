// The emulator half of the parity check: run by run.mjs through tools/loadtest/run-android.ps1 (-Driver ..\parity\phone.mjs), which boots the AVD,
// installs the APK and passes --port --shots --adb (+ --sizes --screens via -Extra). Signs in to a fresh tools/loadtest/mock.mjs, seeds a playlist and
// favourites in the account's profile, then per size: `wm size` + `wm density 320`, every screen shot to <shots>/<size>-<screen>.png, and the
// layout flags read from uiautomator to <shots>/flags.json (with --buttons: the buttons too, to <shots>/buttons.json, via buttons.mjs). Size and density are reset at the end (also on a crash).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { requireEmulator, sh, adb, sleep, setAdb, dump, has, tapNode, tapAt, typeText, key, waitUi, label, shot } from '../loadtest/adbui.mjs';
import { requireMock } from '../loadtest/require-mock.mjs';
import { SIZES, SCREENS, pick } from './common.mjs';
import { BUTTON_SCREENS, readPng, fromPhone } from './buttons.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
setAdb(arg('adb'));
const PORT = Number(arg('port', 8313)), SHOTS = arg('shots', path.join(here, '.shots'));
// --buttons (from run.mjs --buttons): also the screens only read for their buttons, each one's buttons to <shots>/buttons.json
const BUTTONS = process.argv.includes('--buttons');
const sizes = pick(SIZES, arg('sizes')).filter((s) => s.phone), screens = pick([...(BUTTONS ? BUTTON_SCREENS : SCREENS), ...(arg('screens') ? [1, 2, 3, 4, 5].map((k) => ({ id: `home-${k}`, name: `Home, ${k} down` })) : [])], arg('screens'));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, ACT = `${PKG}/com.ipodemu.ui.MainActivity`;
const log = (...a) => console.log(`[phone ${new Date().toTimeString().slice(0, 8)}]`, ...a);

// this run's own emulator (run-android.ps1 names it in ANDROID_SERIAL) and nothing else; run-android.ps1 and adbui already refuse a phone
requireEmulator();
{ const s = adb(['get-serialno']).trim(); const mine = process.env.ANDROID_SERIAL || 'emulator-5554'; if (s !== mine) { console.error('REFUSING: the target is ' + s + ', not ' + mine); process.exit(3); } }

const mock = spawn('node', [path.join(here, '../loadtest/mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '400'], { stdio: 'ignore', windowsHide: true });
const resetScreen = () => { try { sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); } catch { } };
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } resetScreen(); });
process.on('SIGINT', () => process.exit(130));
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await requireMock(MOCK);
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

// the same playlist and favourites as the web gets (as look-1126.mjs seeds them)
{ const AUTH = { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' }, BASE = `http://10.0.2.2:${PORT}`;
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=60`, { headers: AUTH })).json()).Items;
  const song = (i) => ({ p: `${BASE}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const profile = { v: 2, updated: Date.now(), services: {}, favorites: Array.from({ length: 6 }, (_, i) => ({ ...song(i + 20), w: Date.now() - i * 1000 })),
    playlists: [{ id: 'parity1', n: 'Late Night Drive', m: Date.now(), jf: null, tracks: Array.from({ length: 18 }, (_, i) => song(i + 2)) }] };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) }); }

// ---- sign in once (as look-1126.mjs does) ----
// (at a plain phone size whatever the AVD is: on a small square one the keyboard covers the address field)
sh("wm size 1080x2400"); sh("wm density 420"); await sleep(2000);
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${ACT}`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { shot(path.join(SHOTS, 'signin-failed.png')); console.log('no sign-in screen'); process.exit(1); }
tapNode(ui.find((n) => label(n).includes('Sign in with Jellyfin')));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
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
  const nodes = [], stack = [];
  for (const m of xml.matchAll(/<node\b([^>]*?)(\/?)>|<\/node>/g)) {
    if (m[0] === '</node>') { stack.pop(); continue; }
    const a = {}; for (const x of m[1].matchAll(/([\w:-]+)="([^"]*)"/g)) a[x[1]] = x[2];
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(a.bounds || ''); if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    const n = { label: (a.text || a['content-desc'] || '').slice(0, 40), words: a.text || '', clickable: a.clickable === 'true', scrollable: a.scrollable === 'true', x1, y1, x2, y2, parent: stack.at(-1) ?? null, kids: [] };
    n.parent?.kids.push(n); nodes.push(n); if (m[2] !== '/') stack.push(n);
  }
  // a clickable Compose row has no words itself: its first labelled child names it
  const named = (n) => n.label || n.kids.map(named).find(Boolean) || '';
  for (const n of nodes) if (!n.label) n.label = named(n);
  return nodes;
}
const above = (n, f) => { for (let p = n.parent; p; p = p.parent) if (f(p)) return true; return false; };
// (the screenshot is decoded by readPng in buttons.mjs)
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
    over.push(`${a.label || '(unnamed)'} / ${c.label || '(unnamed)'}`);
  }
  if (over.length) out.push({ kind: 'over', text: `overlapping (${over.length}): ` + over.slice(0, 4).join('; ') });
  // anything with words reaching past the sides outside a scrolling row: the screen is wider than the phone
  const wide = nodes.filter((n) => n.label && !inScroller(n) && (n.x1 < -1 || n.x2 > W + 1));
  if (wide.length) out.push({ kind: 'hscroll', text: 'wider than the screen: ' + [...new Set(wide.map((n) => n.label))].slice(0, 4).join(', ') });
  return out;
}

// ---- getting to each screen ----
let W = 1080, H = 2400;
const nodesNow = () => dump() || [];
const tab = async (name) => {
  const u = nodesNow(); const n = u.filter((x) => label(x).toLowerCase() === name.toLowerCase()).sort((a, b) => b.cy - a.cy || a.cx - b.cx)[0];
  if (!n) throw new Error(`no "${name}" tab`); tapNode(n); await sleep(2500);
};
// finds a row by its words, scrolling down a little at a time on a short screen
const tapRe = async (re, minY = 0.12, tries = 4) => {
  for (let i = 0; i < tries; i++) {
    const n = nodesNow().find((x) => re.test(label(x)) && x.cy > H * minY && x.cy < H * 0.97 && x.w > 0);
    if (n) { tapNode(n); await sleep(2500); return; }
    sh(`input swipe ${W / 2} ${H * 0.7} ${W / 2} ${H * 0.35} 400`); await sleep(1200);
  }
  throw new Error('not found: ' + re);
};
const fresh = async () => {
  sh(`am force-stop ${PKG}`); sh(`am start -n ${ACT}`, { quiet: true });
  if (!await waitUi((n) => n.some((x) => /^library$/i.test(label(x))), 60000, 1500)) throw new Error('the app did not open');
  await sleep(1500);
  const g = nodesNow().find((n) => label(n) === 'Got it'); if (g) { tapNode(g); await sleep(800); }
};
const lib = async (re) => { await fresh(); await tab('Library'); await tapRe(re); };
let npOpen = false;
const openNp = async () => {
  if (npOpen) return;
  await lib(/^Songs$/); await tapRe(/^Song \d+$/, 0.25); await sleep(3500);
  // the mini bar: tap its words, left of its buttons
  const p = nodesNow().filter((x) => /^(Pause|Play)$/.test(label(x))).sort((a, b) => b.cy - a.cy)[0];
  if (!p) throw new Error('no mini bar');
  tapAt(Math.round(W * 0.3), p.cy); await sleep(3500); npOpen = true;
};
const npTab = async (re) => { await openNp(); await tapRe(re, 0); };
// the player's More is "More options" since the 28 Nov icon-only buttons
const MORE = /^(More|More options)$/;
const steps = {
  home: async () => { await fresh(); await tab('Home'); },
  search: async () => {
    await fresh(); await tab('Search');
    const f = nodesNow().find((n) => /EditText/.test(n.cls)); if (f) { tapNode(f); await sleep(600); }
    typeText('Song 1'); await sleep(3000); key('KEYCODE_BACK'); await sleep(1500);
  },
  library: async () => { await fresh(); await tab('Library'); },
  songs: () => lib(/^Songs$/),
  album: async () => { await lib(/^Albums$/); await tapRe(/Album \d+/, 0.25); },
  artist: async () => { await lib(/^Artists$/); await tapRe(/^Artist \d+$/, 0.25); },
  playlist: () => lib(/Late Night Drive/),
  'playlist-edit': async () => { await lib(/Late Night Drive/); await tapRe(/^Edit$/, 0.1); },
  favourites: () => lib(/^(Liked songs|Favourites)/),
  downloads: () => lib(/^Offline/),
  // the owner's crash (14 Dec, 1f0): Radio's search, then tap a station; the crash log goes to radio-crash.txt next to the shots
  'radio-search': async () => {
    sh('logcat -c', { quiet: true });
    await fresh(); await tab('Home');
    // the Radio row's See all (Live radio is the last card of a sideways row, off the screen)
    let go = null;
    for (let i = 0; i < 14 && !go; i++) {
      const u = nodesNow(), h = u.find((x) => label(x) === 'Radio' && x.cy > H * 0.12 && x.cy < H * 0.9);
      go = h && u.find((x) => label(x) === 'See all' && Math.abs(x.cy - h.cy) < 80);
      if (!go) { sh(`input swipe ${W / 2} ${H * 0.7} ${W / 2} ${H * 0.35} 400`); await sleep(1200); }
    }
    if (!go) throw new Error('no Radio row on Home');
    tapNode(go); await sleep(3000);
    const f = nodesNow().find((n) => /EditText/.test(n.cls)); if (f) { tapNode(f); await sleep(600); }
    typeText('kiss'); await sleep(6000); key('KEYCODE_BACK'); await sleep(1500);
    try { await tapRe(/^Play /, 0.2); } catch (e) { console.log('radio-search: no station row: ' + e.message); }
    await sleep(6000);
    const log = sh('logcat -d -b crash', { quiet: true }) ?? '';
    (await import('node:fs')).writeFileSync((await import('node:path')).join(process.env.TEMP || '.', 'radio-crash.txt'), log);
    console.log('radio-search: crash log ' + (log.trim() ? 'HAS ' + log.split('\n').length + ' lines' : 'empty'));
  },
  // the server's download log (the web's Downloads page): Settings, down to "Download log"
  'download-log': async () => {
    await fresh(); await tab('Settings');
    for (let i = 0; i < 12; i++) {
      const n = nodesNow().find((x) => /^Download log/.test(label(x)) && x.cy > H * 0.12 && x.cy < H * 0.85 && x.w > 0);
      if (n) { tapNode(n); await sleep(2500); return; }
      sh(`input swipe ${W / 2} ${H * 0.7} ${W / 2} ${H * 0.35} 400`); await sleep(900);
    }
    throw new Error('not found: Download log');
  },
  // no Devices tab on a phone (26 Nov): it opens from the player's More
  devices: async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.5); await tapRe(/^Devices$/, 0.2); npOpen = false; },
  settings: async () => { await fresh(); await tab('Settings'); },
  account: async () => { await fresh(); await tapRe(/^Account: /, 0); await tapRe(/^Account$/, 0); },
  np: async () => { npOpen = false; await openNp(); },
  'np-lyrics': () => npTab(/^Lyrics$/),
  // no Up next slot since 26 Nov (1g): the More sheet lists it (swiping and the Up next line under the controls go there too)
  'np-upnext': async () => { await openNp(); await tapRe(MORE, 0.5); await tapRe(/^Up next$/, 0.2); },
  'np-info': () => npTab(/^(Info|Song info)$/),
  // only read for their buttons (--buttons), as walk-1129.mjs reaches them; each leaves the player shut for the next
  genre: async () => { await lib(/^Genres$/); await tapRe(/^(Rock|Pop|Jazz|Electronic|Classical|Genre \d+)/, 0.25); },
  // the whole of Home, top to bottom (owner, 13 Dec: "…"): each a screen further down
  ...Object.fromEntries([1, 2, 3, 4, 5].map((k) => [`home-${k}`, async () => { await fresh(); await tab('Home'); for (let i = 0; i < k; i++) { sh(`input swipe ${W / 2} ${H * 0.8} ${W / 2} ${H * 0.2} 600`); await sleep(900); } await sleep(1500); }])),
  'home-shelves': async () => { await fresh(); await tab('Home'); sh(`input swipe ${W / 2} ${H * 0.75} ${W / 2} ${H * 0.3} 500`); await sleep(1500); },
  'song-menu': async () => { await lib(/^Songs$/); await tapRe(/^More (options )?for Song \d+/, 0.2); },
  'np-more': async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); npOpen = false; },
  graph: async () => { npOpen = false; await openNp(); await tapRe(/^(Info|Song info)$/, 0.4); await tapRe(/^Full screen$/, 0); npOpen = false; },
  car: async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/^Car mode$/, 0.2); npOpen = false; },
  // the picker's menus and pop-ups (owner, 12 Dec ~23:15)
  'search-empty': async () => { await fresh(); await tab('Search'); },
  'search-suggest': async () => { await fresh(); await tab('Search'); const f = nodesNow().find((n) => /EditText/.test(n.cls)); if (f) { tapNode(f); await sleep(600); } typeText('Aur'); await sleep(2500); },
  filters: async () => { await steps.search(); await tapRe(/Filters/, 0.05); },
  recognise: async () => { await fresh(); await tab('Search'); await tapRe(/(What's this song|Recognise|Shazam)/i, 0); },
  'account-menu': async () => { await fresh(); await tapRe(/^Account: /, 0); },
  'side-menu': async () => { await fresh(); await tapRe(/^Menu$/, 0); },
  playlists: () => lib(/^Playlists$/),
  'library-albums': () => lib(/^Albums$/),
  'library-artists': () => lib(/^Artists$/),
  'library-genres': () => lib(/^Genres$/),
  'album-menu': async () => { await lib(/^Albums$/); await tapRe(/Album \d+/, 0.25); await tapRe(MORE, 0); },
  'playlist-menu': async () => { await lib(/Late Night Drive/); await tapRe(MORE, 0); },
  'add-to-playlist': async () => { await steps['song-menu'](); await tapRe(/^Add to playlist/, 0.1); },
  'queue-menu': async () => { npOpen = false; await steps['np-upnext'](); await tapRe(/^More (options )?for /, 0.2); npOpen = false; },
  'np-rate': async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/^Rate/, 0.1); npOpen = false; },
  'np-speed': async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/^Speed/, 0.1); npOpen = false; },
  'np-sleep': async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/^Sleep/, 0.1); npOpen = false; },
  eq: async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/(Equali[sz]er|^EQ$)/, 0.1); npOpen = false; },
  'dj-panel': async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/(^DJ|The DJ)/, 0.1); npOpen = false; },
  jam: async () => { npOpen = false; await openNp(); await tapRe(MORE, 0.4); await tapRe(/^Jam/, 0.1); npOpen = false; },
  import: async () => { await steps.settings(); await tapRe(/^Import/, 0.1); },
  'audio-test': async () => { await steps.settings(); await tapRe(/^Audio test/, 0.1); },
  ...Object.fromEntries([2, 3, 4, 5].map((n) => ['settings-' + n, async () => {
    await steps.settings(); for (let i = 1; i < n; i++) { sh(`input swipe ${W / 2} ${H * 0.82} ${W / 2} ${H * 0.2} 600`); await sleep(1200); }
  }])),
};

const result = {}, buttons = {};
const saveFlags = () => {
  fs.writeFileSync(path.join(SHOTS, 'flags.json'), JSON.stringify(result, null, 1));
  if (BUTTONS) fs.writeFileSync(path.join(SHOTS, 'buttons.json'), JSON.stringify(buttons, null, 1));
};
for (const size of sizes) {
  W = size.w * 2; H = size.h * 2;
  log(`size ${size.id}: wm size ${W}x${H}, density 320`);
  sh(`wm size ${W}x${H}`); sh('wm density 320'); await sleep(2500);
  // Android caps the override's aspect ratio by the AVD's own screen (a square AVD gives 1080x2160 for 1080x2400): say so on every shot
  const got = /Override size: (\d+)x(\d+)/.exec(sh('wm size', { quiet: true }));
  const note = got && (+got[1] !== W || +got[2] !== H) ? { kind: 'err', text: `emulator gave ${got[1] / 2}×${got[2] / 2} dp, not ${size.w}×${size.h}` } : null;
  if (got) { W = +got[1]; H = +got[2]; }
  const res = (result[size.id] = {});
  npOpen = false;
  for (const scr of screens) {
    let error = null;
    try { await steps[scr.id](); } catch (e) { error = 'could not reach it: ' + String(e.message).split('\n')[0].slice(0, 120); npOpen = false; }
    await sleep(800);
    const png = path.join(SHOTS, `${size.id}-${scr.id}.png`);
    shot(png);
    const nodes = tree(), img = readPng(png);
    const flags = flagsFrom(nodes, W, H, img);
    // the buttons: clickable nodes, with words when a text node is drawn inside them (2 px a dp at density 320)
    if (BUTTONS) (buttons[size.id] ??= {})[scr.id] = !nodes ? { buttons: [], title: null, error: 'no uiautomator dump' }
      : { ...fromPhone(nodes.map((n, i) => ({ label: n.label, text: n.words, clickable: n.clickable, x1: n.x1, y1: n.y1, x2: n.x2, y2: n.y2, i })), { W, H, img, screen: scr.id }), ...(error ? { error } : {}) };
    if (error) flags.unshift({ kind: 'err', text: error });
    if (note) flags.unshift(note);
    res[scr.id] = { flags, ...(error ? { error } : {}) };
    log(`  ${scr.id}${error ? ' (' + error + ')' : ''}: ${flags.map((f) => f.kind).join(',') || 'ok'}`);
    saveFlags();
  }
}
resetScreen();
log('done');
process.exit(0);
