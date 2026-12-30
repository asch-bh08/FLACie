// The theme colour (3u8, 3u9) and the buttons (3t3) on the phone, against the mock library where every song has a cover of its own colour and Song 3's is grey. What is
// measured is the picture on the screen: the hue of the cover, the tabs' chosen one, the bar's Play and the menu, read from the raw screen.
//   run-android.ps1 -Apk <apk> -Driver theme-colour-android.mjs -Label theme     ->  <shots>/theme-*.png
// In four parts, each its own walk (--part, else usual):
//   node squad/test/check.mjs --walk "theme-colour-android.mjs --part usual" "theme-colour-android.mjs --part sizes" "theme-colour-android.mjs --part online" --no-wait
//   node squad/test/check.mjs --walk "page-android.mjs --run theme-colour-android.mjs --part speed --old v1.0.0-b149.113" --no-wait
// usual: whose colour is worn where. sizes: an album and its menu on the smallest phone, big text and unfolded. online: an album and a song found online
// (the public catalogue, so the emulator needs the internet) wear their cover's colour. speed: opening and scrolling, on Android's own clocks.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8398)), SHOTS = arg('shots', '.'), PART = arg('part', 'usual'), PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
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
const done = () => { big(false); const f = results.filter((r) => !r[1]).length; console.log(`theme ${PART}: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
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

/** A song put on and paused (a screen read finds nothing while the bar's marks move): the other parts need a colour that is the song's. */
const songOn = async () => {
  await tab('Library'); await tab('Library'); await tapOn(/^Songs$/); if (!await tapOn(/^Song 1$/, 400)) { check('a song is tapped', false); snap('no-song'); done(); }
  for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(500);
  check('it plays', mediaSession().state === 3); sh('input keyevent KEYCODE_MEDIA_PAUSE'); await sleep(1500);
};
/** The chosen tab's colour wherever the tabs stand: along the foot, or on a rail at the side when unfolded. */
const chosen = () => { const u = dump() || [], s = screen(); return u.filter((n) => TABS.test(label(n)) && (n.cy > s.h * .85 || n.cx < s.w * .2)).map((n) => box(s, n)).find((h) => h !== null) ?? null; };
const PLAYS = /^Play( (album|ep|single))?$/i;

// ---- sizes: the colour and the page at every size ----
if (PART === 'sizes') {
  await songOn(); if (!await album(2)) { check('an album opens', false); snap('no-album'); done(); }
  const own = (await look('s-album')).tab; check('the album has a colour', own !== null, `tabs ${own}`);
  const up = async () => { for (let i = 0; i < 3; i++) { const s = screen(); sh(`input swipe ${s.w >> 1} ${Math.round(s.h * .35)} ${s.w >> 1} ${Math.round(s.h * .8)} 150`); } await sleep(1500); };
  const same = async (n, what) => { const h = chosen(); check(`${n}: ${what} keeps the album's colour`, near(h, own, 15), `${own} then ${h}`); };
  await fitsEverywhere({ name: 'theme-album', there: /^Song \d+$|^Shuffle$/, check, shots: SHOTS, before: async (n) => { await up(); await same(n, 'the album'); } });
  await up();
  await fitsEverywhere({ name: 'theme-menu', there: /^(Play next|Add to queue|Share|Add to playlist|Go to artist)/, check, shots: SHOTS, at: [0.85, 0.55], before: async (n) => {
    if (find(dump() || [], /^Drag to close$/)) await back();
    await up(); const s = screen(), m = (dump() || []).find((x) => /^More/.test(label(x)) && x.cy < s.h * .8);
    check(`${n}: the album has a menu`, !!m); if (m) { tapNode(m); await sleep(2000); }
    const u = dump() || [], shown = screen(), h = hue(shown, Math.round(shown.w * .02), Math.round(shown.h * .6), Math.round(shown.w * .98), Math.round(shown.h * .95), 12);
    check(`${n}: the menu wears the album's colour`, near(h, own, 40), `menu ${h}, album ${own}${u.length ? '' : ', no screen read'}`);
  } });
  done();
}

// ---- online: an album and a song the library lacks, on pages of their own ----
if (PART === 'online') {
  await songOn(); await tab('Settings'); const song = (await look('o-song')).tab;
  /** How much of a box is within reach of one hue (0 to 1): only a cover mostly of one colour says what should be worn. */
  const share = (s, x1, y1, x2, y2, of) => { let n = 0, all = 0; for (let y = y1; y < y2; y += 4) for (let x = x1; x < x2; x += 4) { all++; const c = hsl(s.at(x, y)); if (c.d >= 40 && near(Math.round(c.h), of, 30)) n++; } return n / all; };
  const search = async (q) => {
    await tab('Search'); const u = await sure((n) => n.some((x) => /EditText/.test(x.cls) || /^Songs, albums/.test(label(x))));
    const b = u.find((x) => /EditText/.test(x.cls)) ?? u.find((x) => /^Songs, albums/.test(label(x))); if (!b) return null;
    tapAt(b.cx, b.cy); await sleep(900); key('KEYCODE_MOVE_END'); for (let k = 0; k < 4; k++) sh('input keyevent ' + 'KEYCODE_DEL '.repeat(10).trim()); typeText(q); await sleep(900); if (keyboard()) key('KEYCODE_BACK');
    const cards = (n) => n.find((x) => /, (Album|EP|Single) by /.test(label(x)) && !/In your library/.test(label(x)) && x.cy < screen().h * .8);
    let r = await waitUi((n) => !!cards(n), 20000, 1000); if (!r) { sh('input swipe 540 1500 540 900 400'); await sleep(1500); r = dump(); }
    return r && cards(r);
  };
  let worn = null, cover = null, page = null;
  for (const q of ['coldplay parachutes', 'nirvana nevermind', 'lorde melodrama', 'taylor swift red', 'daft punk discovery', 'katy perry teenage dream']) {
    const card = await search(q); if (!card) { console.log(`  ${q}: no album card`); continue; }
    tapAt(card.x1 + 60, card.y1 + 60);
    page = await waitUi((n) => n.some((x) => /^Play (album|ep|single)$/i.test(label(x))), 20000, 1000); if (!page) { await back(); continue; }
    await sleep(4000); const l = await look('o-album'), x1 = Math.round(l.s.w * .2), x2 = Math.round(l.s.w * .8), y1 = Math.round(l.s.h * .14), y2 = Math.round(l.s.h * .4);
    cover = hue(l.s, x1, y1, x2, y2); const much = cover === null ? 0 : share(l.s, x1, y1, x2, y2, cover);
    console.log(`  ${q}: cover ${cover}, ${Math.round(much * 100)}% of it, song ${song}, tabs ${l.tab}`);
    if (much >= .4 && !near(cover, song, 40)) { worn = l; break; }
    cover = null; await back();
  }
  check('an album found online with a cover of one colour was opened', !!worn, 'none of the searches gave one: the catalogue or its covers did not come');
  if (!worn) done();
  check("an album found online wears its cover's colour", near(worn.tab, cover, 45), `cover ${cover}, tabs ${worn.tab}`);
  const play = worn.u.find((x) => PLAYS.test(label(x)) && x.cy < worn.s.h * .75);
  check('and so does its Play', !!play && near(box(worn.s, play), worn.tab, 20), `Play ${box(worn.s, play)}, tabs ${worn.tab}`);
  // one of its songs, on its own page
  { const on = () => { const u = dump() || [], h = screen().h, head = u.find((x) => label(x) === 'Songs' && x.cy < h * .8); return head && u.find((x) => x.cy > head.cy + head.h && x.cy < h * .8 && /\D/.test(label(x)) && !TABS.test(label(x))); };
    let row = on(); for (let i = 0; i < 4 && !row; i++) { sh('input swipe 540 1500 540 900 400'); await sleep(1200); row = on(); }
    if (row) { tapNode(row); await sleep(5000); const l = await look('o-song-page'), b = l.u.find((x) => /^(Download|Try again|Play)$/.test(label(x)) && x.cy < l.s.h * .85);
      check("a song found online wears its cover's colour, its button too", !!b && near(l.tab, cover, 45) && near(box(l.s, b), l.tab, 20), `cover ${cover}, tabs ${l.tab}, button ${box(l.s, b)}`); await back(); }
    else check('the album found online lists its songs', false); }
  const up = async () => { for (let i = 0; i < 3; i++) { const s = screen(); sh(`input swipe ${s.w >> 1} ${Math.round(s.h * .35)} ${s.w >> 1} ${Math.round(s.h * .8)} 150`); } await sleep(1500); };
  await fitsEverywhere({ name: 'theme-online', there: /^(Play (album|ep|single)|Songs)$/i, check, shots: SHOTS, before: async (n) => { await up(); const h = chosen(); check(`${n}: the album found online keeps its colour`, near(h, worn.tab, 15), `${worn.tab} then ${h}`); } });
  await back(); await tab('Settings'); const after = (await look('o-closed')).tab; check("closed, the song's colour is back", near(after, song, 15), `song ${song}, tabs ${after}`);
  done();
}

// ---- speed: opening an album and scrolling pages that wear a colour ----
if (PART === 'speed') {
  for (const x of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${x} 1`);
  await songOn();
  const table = () => sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => { const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','), a = h.indexOf('IntendedVsync'), b = h.indexOf('FrameCompleted'); return b < 0 ? [] : l.slice(1).map((r) => r.split(',')).map((c) => ({ at: Number(c[b]) / 1e6, took: (c[b] - c[a]) / 1e6 })).filter((x) => x.at > 0 && x.at < 1e15 && x.took > 0 && x.took < 5000); }).sort((x, y) => x.at - y.at);
  const clear = () => { sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); }, touched = () => Number(/(\d+\.\d+).*input_interaction/.exec(sh('logcat -d -b events -v monotonic', { quiet: true }).split('\n').find((l) => /input_interaction/.test(l)) ?? '')?.[1] ?? NaN) * 1000;
  const mid = (l, k = .5) => Math.round([...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))]);
  if (!await album(2)) { check('an album opens', false); snap('no-album'); done(); }
  await back(); const card = (await sure((n) => n.some((x) => /Artist 002 Album/.test(label(x))))).find((x) => /Artist 002 Album/.test(label(x)) && x.cy > 300);
  if (!card) { check('back on the albums', false); snap('no-card'); done(); }
  const first = [], slow = [];
  for (let i = 0; i < 9; i++) {
    tapAt(540, 20); await sleep(400);   // (Android writes a touch down only when it goes to another window than the last one: the status bar first)
    clear(); tapNode(card); await sleep(2000); const t = touched(), f = table().filter((x) => x.at > t && x.at < t + 1800); if (f.length) { first.push(Math.round(f[0].at - t)); slow.push(Math.max(...f.map((x) => x.took))); } await back();
  }
  check('opening was measured', first.length >= 6, `${first.length} times`); console.log(`SPEED opening an album: first answer ${mid(first)} ms (${first.join(', ')}), slowest frame ${mid(slow)} ms`);
  const scroll = async (what) => { const took = []; for (let i = 0; i < 12; i++) { const up = i % 6 < 3; clear(); sh(`input swipe 400 ${up ? 1600 : 700} 400 ${up ? 700 : 1600} 200`); await sleep(900); took.push(...table().map((x) => x.took)); } check(`${what}: scrolling was measured`, took.length > 30, `${took.length} frames`); if (took.length) console.log(`SPEED scrolling, ${what}: frame ${mid(took)} ms, nine in ten under ${mid(took, .9)} ms, ${took.length} frames`); };
  tapNode(card); await sleep(2500); await scroll('the album'); await tab('Settings'); await scroll('Settings');
  done();
}

// ---- nothing playing: the fixed colour, an album's own, then the cover seen last ----
await tab('Settings'); const first = await look('0-nothing-yet'); check('nothing playing, nothing seen: still a colour', first.tab !== null, `tabs ${first.tab}`);
if (!await album(2)) { check('an album opens', false); snap('no-album'); done(); } let a = await look('1-album');
const cover2 = hue(a.s, a.s.w * .3, a.s.h * .1, a.s.w * .7, a.s.h * .22);
check("an album wears its cover's colour", near(a.tab, cover2), `cover ${cover2}, tabs ${a.tab}`);
await tab('Settings'); const seen = await look('2-settings-last-seen'); check('nothing playing: a plain page wears the cover seen last', near(seen.tab, a.tab, 12), `album ${a.tab}, Settings ${seen.tab}`);
const glow = hue(seen.s, seen.s.w * .3, seen.s.h * .005, seen.s.w * .7, seen.s.h * .06, 12), foot = hue(seen.s, 0, seen.s.h * .75, seen.s.w * .03, seen.s.h * .82, 12);
check('with its light at the top, gone lower down', near(glow, a.tab, 35) && foot === null, `top ${glow}, lower ${foot}`);
check('the grey album opens', await album(3)); const g = await look('3-grey-album'); check("a grey cover's page is grey, as Now Playing is (4w3, 28 Dec; before that it kept the cover seen last)", g.tab === null, `tabs ${g.tab}`);
// the page's own buttons too: nothing in another cover's colour
{ const b = g.u.find((x) => /^Play( |$)/.test(label(x)) && x.cy < g.s.h * .75); check('and so is its Play', !!b && box(g.s, b) === null, `Play ${b ? box(g.s, b) : 'not there'}`); }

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
