// The theme colour (3u8, 3u9) and the buttons (3t3) on the phone, against the mock library where every song has a cover of its own colour and Song 3's is grey. What is
// measured is the picture on the screen: the hue of the cover, the tabs' chosen one, the bar's Play and the menu, read from the raw screen.
//   run-android.ps1 -Apk <apk> -Driver theme-colour-android.mjs -Label theme     ->  <shots>/theme-*.png
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8398)), SHOTS = arg('shots', '.'), PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '60', '--nopic', '0', '--wavsec', '240',
  '--colours', '--album-art', '0', '--grey', '3'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);
requireEmulator(); await requireMock(MOCK);

const results = [];
const check = (name, ok, info = '') => { results.push([name, !!ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const big = (on) => { sh(`settings put system font_scale ${on ? '1.5' : '1.0'}`); };
const done = () => { big(false); const f = results.filter((r) => !r[1]).length; console.log(`theme: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const snap = (n) => shot(path.join(SHOTS, `theme-${n}.png`));
const sure = async (fn, ms = 15000) => (await waitUi(fn, ms, 700)) || dump() || [];

// ---- the screen's own pixels ----
function screen() {
  const b = adb(['exec-out', 'screencap'], { buffer: true, timeout: 30000 }), w = b.readUInt32LE(0), h = b.readUInt32LE(4), off = b.length - w * h * 4;
  return { w, h, at: (x, y) => { const i = off + (Math.round(y) * w + Math.round(x)) * 4; return [b[i], b[i + 1], b[i + 2]]; } };
}
const hsl = ([r, g, b]) => { const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; return { h: !d ? 0 : 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4), d }; };
/** The hue most of the colour in a box is of (degrees); null: greys only. [least]: how strong a colour has to be. */
function hue(s, x1, y1, x2, y2, least = 40) {
  let n = 0, all = 0; const bins = Array.from({ length: 36 }, () => [0, 0, 0]);
  for (let y = y1; y < y2; y += 3) for (let x = x1; x < x2; x += 3) { all++; const c = hsl(s.at(x, y)); if (c.d < least) continue; n++; const b = bins[Math.floor(c.h / 10) % 36], a = c.h * Math.PI / 180; b[0] += Math.cos(a) * c.d; b[1] += Math.sin(a) * c.d; b[2] += c.d; }
  if (n < all * .002) return null;
  const k = bins.map((_, i) => [0, 1, 35].reduce((t, j) => t + bins[(i + j) % 36][2], 0)), i = k.indexOf(Math.max(...k));
  const [x, y] = [0, 1, 35].reduce((t, j) => [t[0] + bins[(i + j) % 36][0], t[1] + bins[(i + j) % 36][1]], [0, 0]);
  return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360);
}
const near = (a, b, by = 28) => a !== null && b !== null && Math.abs((a - b + 540) % 360 - 180) <= by;
const box = (s, n, least) => n ? hue(s, Math.max(0, n.x1), Math.max(0, n.y1), Math.min(s.w, n.x2), Math.min(s.h, n.y2), least) : null;
const TABS = /^(Home|Search|Library|Settings)$/;
/** The chosen tab's colour: the only colour in the row of tabs. */
const tabs = (s, u) => { const t = u.filter((n) => TABS.test(label(n)) && n.cy > s.h * .85); return t.length ? hue(s, 0, Math.min(...t.map((n) => n.y1)), s.w, Math.min(s.h, Math.max(...t.map((n) => n.y2)))) : null; };
const look = async (name) => { await sleep(1800); const u = dump() || [], s = screen(); snap(name); return { u, s, tab: tabs(s, u) }; };

// ---- sign in ----
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); big(false); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
if (!await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 1500)) { check('the sign-in screen', false); snap('no-login'); done(); }
const edit = (n) => n.find((x) => /EditText/.test(x.cls)); let field; const url = `http://10.0.2.2:${PORT}`; let typed = false;
for (let i = 0; i < 4 && !field; i++) { const b = find(dump() || [], 'Sign in with Jellyfin'); if (b) tapNode(b); field = edit((await waitUi((n) => !!edit(n), 8000, 500)) || []); }
if (!field) { check('the server box', false); snap('no-box'); done(); }
for (let i = 0; i < 4 && !typed; i++) {
  tapAt(field.cx, field.cy); await sleep(900); key('KEYCODE_MOVE_END'); if (i) for (let k = 0; k < url.length; k += 10) sh('input keyevent ' + 'KEYCODE_DEL '.repeat(10).trim());
  typeText(url); typed = !!await waitUi((n) => n.some((x) => x.text === url), 4000, 500);
}
key('KEYCODE_BACK'); await sleep(600);
{ const q = find(await sure((n) => has(n, 'Sign in with Quick Connect')), 'Sign in with Quick Connect'); if (q) tapNode(q); }
if (!await waitUi((n) => n.some((x) => /^Library$/.test(label(x))), 60000, 1500)) { check('signed in', false); snap('not-in'); done(); }
await sleep(3000); { const g = find(dump() || [], /^Got it$/); if (g) { tapNode(g); await sleep(800); } }

const H = screen().h;
const tab = async (name) => { const n = (dump() || []).find((x) => label(x) === name && x.cy > H * .85); if (n) { tapNode(n); await sleep(1500); } return !!n; };
const back = async () => { key('KEYCODE_BACK'); await sleep(1500); };
/** Taps the first thing called [re], looking further down the page for it (the Library's Songs and Albums are below Together). */
const tapOn = async (re, minY = 300) => {
  const ok = (x) => re.test(label(x)) && x.cy > minY && x.cy < H * .82; let u = [];
  for (let i = 0; i < 8; i++) { u = (await waitUi((x) => x.some(ok), i ? 2500 : 6000, 700)) || dump() || []; const n = u.find(ok); if (n) { tapNode(n); await sleep(2500); return true; } sh('input swipe 540 1600 540 800 400'); await sleep(900); }
  console.log(`  not found: ${re}; on screen: ${u.map(label).filter(Boolean).slice(0, 30).join(' | ')}`); return false;
};
const keyboard = () => /mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }));
/** The album of "Artist 00n", from the Library's Albums. */
const album = async (n) => { await tab('Library'); await tab('Library'); await tapOn(/^Albums$/); return tapOn(new RegExp(`Artist 00${n} Album`), 500); };

// ---- nothing playing: the fixed colour, an album's own, then the cover seen last ----
await tab('Settings'); const first = await look('0-nothing-yet'); check('nothing playing, nothing seen: still a colour', first.tab !== null, `tabs ${first.tab}`);
if (!await album(2)) { check('an album opens', false); snap('no-album'); done(); } let a = await look('1-album');
const cover2 = hue(a.s, a.s.w * .3, a.s.h * .1, a.s.w * .7, a.s.h * .22);
check("an album wears its cover's colour", near(a.tab, cover2), `cover ${cover2}, tabs ${a.tab}`);
await tab('Settings'); const seen = await look('2-settings-last-seen'); check('nothing playing: a plain page wears the cover seen last', near(seen.tab, a.tab, 12), `album ${a.tab}, Settings ${seen.tab}`);
const glow = hue(seen.s, seen.s.w * .3, seen.s.h * .005, seen.s.w * .7, seen.s.h * .06, 12), foot = hue(seen.s, 0, seen.s.h * .75, seen.s.w * .03, seen.s.h * .82, 12);
check('with its light at the top, gone lower down', near(glow, a.tab, 35) && foot === null, `top ${glow}, lower ${foot}`);
check('the grey album opens', await album(3)); const g = await look('3-grey-album'); check('a grey cover falls back to the cover seen last', near(g.tab, a.tab, 12), `tabs ${g.tab}`);

// ---- a song on ----
await tab('Library'); await tab('Library'); await tapOn(/^Songs$/); if (!await tapOn(/^Song 1$/, 400)) { check('a song is tapped', false); snap('no-song'); done(); }
for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(500);
check('it plays', mediaSession().state === 3); sh('input keyevent KEYCODE_MEDIA_PAUSE'); await sleep(1500);
const bar = (u) => u.find((x) => /^(Play|Pause)$/.test(label(x)) && x.cy > H * .75);
await tab('Home'); await tab('Home'); const home = await look('4-home');
await tab('Settings'); const plain = await look('5-settings-song'); const song = box(plain.s, bar(plain.u));
check("a plain page wears the song's colour", near(plain.tab, song), `song ${song}, tabs ${plain.tab}`);
check('Home follows the song', near(home.tab, song), `tabs ${home.tab}`);
let other = 0; for (const n of [2, 4, 5, 6]) { if (!await album(n)) continue; a = await look(`6-album-${n}`); if (!near(a.tab, song, 40)) { other = n; break; } await back(); }
check('an album of another colour wears its own', other > 0, `tabs ${a.tab}, song ${song}`);
check("the bar keeps the song's", near(box(a.s, bar(a.u)), song, 15), `bar ${box(a.s, bar(a.u))}`);
{ const m = a.u.find((x) => /^More/.test(label(x)) && x.cy < H * .8); check('the album has a menu', !!m);
  if (m) { tapNode(m); const u = await look('7-menu'), sheet = hue(u.s, u.s.w * .02, u.s.h * .6, u.s.w * .98, u.s.h * .95, 12);
    check("its menu wears the album's colour", near(sheet, a.tab, 40), `menu ${sheet}, album ${a.tab}`); await back(); } }
await tab('Settings'); const again = await look('8-settings-again'); check("and Settings goes back to the song's", near(again.tab, song), `tabs ${again.tab}`);

// ---- 3t3: a button that can't be used is faint as a whole, and full once it can ----
// (red until 23 Dec, on the app without this change too: the walk looked for a "Playlists" tile. The Library has none: its heading "Your playlists" opens the page with
// New playlist, and the walk scrolled past it to the bottom. So: from the top, by the heading's name)
await tab('Library'); await tab('Library'); for (let i = 0; i < 3; i++) { sh('input swipe 540 800 540 1700 200'); await sleep(700); } await tapOn(/^Your playlists$/);
if (await tapOn(/^New playlist$/, 200)) {
  if (keyboard()) { key('KEYCODE_BACK'); await sleep(1000); }
  const create = (u) => u.find((x) => label(x) === 'Create');
  const bright = (l) => { const n = create(l.u); if (!n) return 0; let t = 0; for (const x of [n.x1 + n.w * .14, n.x2 - n.w * .14]) t += Math.max(...l.s.at(x, n.cy)); return Math.round(t / 2); };
  const no = bright(await look('9-create-faint')); typeText('Mix'); const yes = bright(await look('9-create-ready'));
  check('Create is faint until there is a name', no > 0 && no < yes * .7, `${no} then ${yes}`); key('KEYCODE_BACK'); await sleep(800);
} else check('New playlist is there', false);

// ---- big text, then offline ----
big(true); await sleep(3000); await tab('Settings'); let u = await look('10-big-text'); check('big text: the same colour', near(u.tab, song), `tabs ${u.tab}`);
if (other && await album(other)) { u = await look('11-album-big-text'); check('big text: the album its own', near(u.tab, a.tab, 15), `tabs ${u.tab}`); }
big(false); await sleep(2500);
mock.kill('SIGKILL'); await sleep(800); sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
await waitUi((n) => n.some((x) => /^Library$/.test(label(x))), 60000, 1500); await sleep(4000);
await tab('Settings'); u = await look('12-offline'); check("offline, after a restart: still the song's colour", near(u.tab, song), `tabs ${u.tab}`);
done();
