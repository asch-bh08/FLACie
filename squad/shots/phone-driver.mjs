// run-android.ps1's driver for phone-shot.mjs: signs in to the mock, opens the page named in SQUAD_PHONE_PAGE, saves phone.png in --shots.
// (sign-in and the way to each page are page-shots.mjs's)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const tools = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ipodsync', 'tools', 'loadtest');
import { requireEmulator, sh, drag, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession } from '../../ipodsync/tools/loadtest/adbui.mjs';
import { seedProfile } from '../../ipodsync/tools/loadtest/signin-android.mjs';
import { typeAddress } from '../../ipodsync/tools/loadtest/signin-ui.mjs';
import { requireMock } from '../../ipodsync/tools/loadtest/require-mock.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), PAGE = process.env.SQUAD_PHONE_PAGE || 'home', PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
// Now Playing and the bar as at home, with the DJ and the microphone (4d4), and a song with loud and quiet parts
const LONG_LIST = 'Songs for a very long walk home through the city when it rains and nobody else is awake';
const DJ_PAGES = ['playing', 'says-chip', 'says-bar'], WIDTH = Number(arg('width', process.env.SQUAD_PHONE_WIDTH || 0));   // --width 390: the screen that many dp wide and 844 tall, as web-shot's phone
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(tools, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', PAGE === 'library-speed' ? '10000' : '200', '--streamms', '300', ...(PAGE === 'one-cover' ? [] : ['--covers']), ...(PAGE === 'home' ? ['--played', '30'] : []), ...(PAGE === 'song-menu' ? ['--long', '1'] : []), ...(DJ_PAGES.includes(PAGE) ? ['--wavsec', '180', '--loud', '1'] : []), ...(PAGE === 'make-version' || PAGE === 'hand-over' || PAGE === 'long-play' ? ['--wavsec', '180'] : [])], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);
if (DJ_PAGES.includes(PAGE)) await fetch(`${MOCK}/__dj?web=http://10.0.2.2:${PORT}`);
if (PAGE === 'make-version' || PAGE === 'hand-over') await fetch(`${MOCK}/__remix?web=http://10.0.2.2:${PORT}`);
const LIBRARY = ['library-page', 'library-long', 'library-speed'].includes(PAGE);
if (PAGE === 'playlist' || PAGE === 'home' || PAGE === 'home-speed' || PAGE === 'long-play' || PAGE === 'top-more' || LIBRARY || PAGE === 'liked-page') {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const tracks = Array.from({ length: 16 }, (_, i) => items[(i * 11) % items.length]).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist }));
  // songs of just [k] albums, turn about, for the playlists whose covers are looked at (4a5)
  // (the made-up albums have only a few of these songs each: the fullest first, up to four from each)
  const byAlbum = Object.values(items.filter((x) => x.Album).reduce((m, x) => ((m[`${x.AlbumArtist} ${x.Album}`] ??= []).push(x), m), {})).sort((a, b) => b.length - a.length);
  const ofAlbums = (k) => byAlbum.slice(0, k).flatMap((a) => a.slice(0, 4)).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist }));
  await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: LIBRARY || PAGE === 'liked-page' ? tracks.map((t, i) => ({ ...t, w: Date.now() - i })) : [], playlists: (PAGE === 'library-long' ? ['Songs For A Very Long Journey Through The Mountains At Night', 'Kitchen', 'Long runs'] : LIBRARY ? ['Late night drive', 'Kitchen', 'Long runs', 'Sunday', /* (a name that rolls draws for ever: with it in sight "standing still" was never, 24 Dec) */ PAGE === 'library-speed' ? 'Mountains' : 'Songs For A Very Long Journey Through The Mountains At Night', 'Gym', 'Focus', 'Rain', 'Party', 'Old favourites', 'Garden'] : PAGE === 'home' || PAGE === 'home-speed' ? ['Late night drive', 'Kitchen', 'Long runs', 'Sunday', 'Old favourites'] : ['Late night drive']).map((n, i) => ({ id: `shot${i}`, n, m: Date.now() - i * 1000, jf: null, tracks: [...tracks.slice(i * 3), ...tracks.slice(0, i * 3)] })).concat(PAGE === 'top-more' ? [{ id: 'none', n: 'Nothing yet', m: Date.now() - 9000, jf: null, tracks: [] }] : []).concat(PAGE === 'long-play' ? [['One record', 1], ['Two of a kind', 2], [LONG_LIST, 5]].map(([n, k], i) => ({ id: `albums${i}`, n, m: Date.now() - (i + 1) * 1000, jf: null, tracks: ofAlbums(k) })) : []) });
}
requireEmulator(); await requireMock(MOCK);

const fail = (m) => { try { shot(path.join(arg('shots', '.'), 'failed.png')); } catch { } console.log(`not found: ${m}`); process.exit(1); };
sh('logcat -G 8M; logcat -c', { quiet: true }); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000); if (!ui) fail('the sign-in screen');
// the sign-in screens (3r2), each step at the usual width and the first two on narrow phones; `signin` ends here
if (PAGE === 'signin') {
  const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)), texts = () => (dump() || []).map(label).filter(Boolean); let ok = true;
  const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
  const press = async (re) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y))), 15000, 500))?.find((y) => re.test(label(y))); if (!n) { check(`${re} is there`, false, texts().join(' | ')); return false; } tapNode(n); await sleep(1500); return true; };
  await sleep(1500); pic('phone'); pic('start');
  await press(/^Sign in with Jellyfin$/); pic('server');
  if ((dump() || []).some((x) => /Quick Connect: you get a code/.test(label(x)))) process.exit(0);   // the old look: its two pictures are all
  check('the server has its page', texts().some((x) => /Your Jellyfin server/.test(x)));
  await press(/^Use a password instead$/); pic('password'); check('the account has its page', texts().some((x) => /^Your account$/.test(x)) && texts().includes('Username'));
  await press(/^Back$/); check('Back goes to the server', texts().some((x) => /Your Jellyfin server/.test(x))); await press(/^Back$/); check('and then to the start', texts().includes('Sign in with a NAS'));
  await press(/^Sign in with a NAS$/); pic('nas'); check('the NAS has its page', texts().some((x) => /^Your NAS$/.test(x)) && texts().includes('Shared folder')); key('KEYCODE_BACK'); await sleep(1200);
  await press(/^Music on this phone$/); pic('this-phone'); check('music on this phone says what it asks for', texts().includes('Allow access and start') && texts().includes('Start without access')); key('KEYCODE_BACK'); await sleep(1200);
  for (const [d, w] of [[480, 360], [540, 320]]) { sh(`wm density ${d}`); await sleep(3500); pic(`start-${w}`); const n = (dump() || []).filter((x) => /^(Sign in with|Music on this)/.test(label(x))); check(`${w} dp: the three ways in are on the screen`, n.length === 3 && n.every((x) => x.cy < 2380)); }
  // 4d5: the name is on every step and nothing is pushed off by it: the smallest phone with 130 % text, the keyboard open, a tablet, a phone on its side
  const named = (dump() || []).some((x) => label(x) === 'FLACie');
  const whole = (name, re, n) => { const u = dump() || [], h = Math.max(...u.map((x) => x.y2)), it = u.filter((x) => re.test(label(x))), logo = u.find((x) => label(x) === 'FLACie'); check(`${name}: what the step needs is whole`, it.length >= n && it.every((x) => x.y2 <= h && x.y2 - x.y1 > 60), it.map((x) => `${label(x)} ${x.y1}-${x.y2}`).join(', '));
    if (named) check(`${name}: the name is whole and clear of the rest`, !!logo && logo.y1 >= 0 && !it.some((x) => x.y1 < logo.y2 && x.y2 > logo.y1 && x.x1 < logo.x2 && x.x2 > logo.x1), logo ? `${logo.x1},${logo.y1}-${logo.x2},${logo.y2}` : 'not there'); };
  sh('settings put system font_scale 1.3'); await sleep(3500); pic('small-big-text'); whole('320 dp, 130 %, start', /^(Sign in with|Music on this)/, 3);
  await press(/^Sign in with Jellyfin$/); pic('small-server'); whole('320 dp, 130 %, server', /^(Back$|Your Jellyfin server|Continue)/, 3);
  tapNode((dump() || []).find((x) => /EditText/.test(x.cls))); await sleep(2500); pic('small-keyboard'); whole('320 dp, 130 %, keyboard', /^(Back$|Your Jellyfin server)/, 2); key('KEYCODE_BACK'); await sleep(1000);
  await press(/^Use a password instead$/); pic('small-password'); whole('320 dp, 130 %, password', /^(Back$|Your account$)/, 2); await press(/^Back$/); await press(/^Back$/);
  sh('settings put system font_scale 1.0'); sh('wm density 240'); await sleep(4000); pic('tablet'); whole('a tablet, start', /^(Sign in with|Music on this)/, 3); await press(/^Sign in with Jellyfin$/); pic('tablet-server'); whole('a tablet, server', /^(Back$|Your Jellyfin server|Continue)/, 3); await press(/^Back$/);
  sh('wm density reset'); sh('wm size 2400x1080'); await sleep(4000); pic('side'); whole('on its side, start', /^(Sign in with Jellyfin|Sign in with a NAS)/, 2); sh('wm size reset');
  sh('wm density reset'); await sleep(3000);
  // a server that isn't there says so, on the page it happened on
  await press(/^Sign in with Jellyfin$/); const f = (dump() || []).find((x) => /EditText/.test(x.cls)); tapNode(f); await sleep(800); typeText('http://10.0.2.2:1'); await sleep(1000); key('KEYCODE_BACK'); await sleep(800);
  await press(/^Continue/); check('a wrong address is said on its page', !!await waitUi((n) => n.some((x) => /reach|refused|connect|fail/i.test(label(x)) && !/Quick Connect/.test(label(x))), 20000, 700), texts().join(' | ')); pic('refused');
  // the code, waited for, then approved: Home
  await press(/^Back$/); await press(/^Sign in with Jellyfin$/); const URL1 = `http://10.0.2.2:${PORT}`;
  for (let i = 0; i < 4 && !texts().includes(URL1); i++) { const e = (dump() || []).find((x) => /EditText/.test(x.cls)); tapNode(e); await sleep(700); key('KEYCODE_MOVE_END'); for (let k = 0; k < 24; k++) key('KEYCODE_DEL'); typeText(URL1); await sleep(1500); }
  key('KEYCODE_BACK'); await sleep(800); await fetch(`${MOCK}/__quick?hold=1`); await press(/^Continue/);
  check('the code has its page', !!await waitUi((n) => n.some((x) => /^Enter this code$/.test(label(x))) && n.some((x) => /^\d( \d){5}$|^\d{3} \d{3}$/.test(label(x))), 20000, 700), texts().join(' | ')); pic('code');
  await fetch(`${MOCK}/__quick?hold=0`); check('approved, you are in', !!await waitUi((n) => n.some((x) => /^Home$/.test(label(x))), 40000, 1000)); pic('in');
  console.log(ok ? 'signin: all passed' : 'signin: FAILED'); process.exit(ok ? 0 : 1);
}
// (a tap while the first screen is still opening can be lost: tapped again)
const box = (n) => n.find((x) => /EditText/.test(x.cls)); let field;
for (let i = 0; i < 4 && !field; i++) {
  const b = find(dump() || [], 'Sign in with Jellyfin'); if (b) tapNode(b);
  field = box((await waitUi((n) => !!box(n), 12000, 1000)) || []);
}
if (!field) fail('the server box');
// (typed as every other walk does: this had a way of its own, and on a slow emulator the keyboard swallowed the address four times in a row, 23 Dec)
if (await typeAddress(dump() ?? [], `http://10.0.2.2:${PORT}`).catch((e) => fail(e.message)) === false) fail('Back left the sign-in page');
if (!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Signing in'), 60000, 1500)) fail('Home: the sign-in did not go through');
await sleep(6000);

// `scroll`: the thing may be below the screen (the Library's tiles)
// (the page's foot reached: the thing can stand lower than [maxY] there, down to the playing bar or the tabs. On a 390 dp screen Songs did, 23 Dec)
const roomAbove = () => { const u = dump() || [], h = Math.max(...u.map((x) => x.y2)), low = u.filter((x) => x.cy > h * .75 && /^(Library|Explore|Home|Hide player|Pause|Play)$/.test(label(x))).map((x) => x.y1); return Math.min(h, ...low) - 40; };
const tap = async (re, minY = 0, maxY = 1e9, scroll = false) => {
  // (down the page and then back up: a page that filled in late was swiped past what was looked for, and it stood just above the line, 23 Dec)
  // (what each look saw is said when it is not found: only the last one was, the top of the page again, 24 Dec)
  // (down until the page stands still, its foot: at 320 dp with big text the Library is longer than the eleven swipes it got, 24 Dec)
  const way = []; let up = false, before = '';
  for (let i = 0; i < (scroll ? 44 : 6); i++) { const u = dump(), l = (u ?? []).filter((x) => label(x)), n = l.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY), hid = l.find((x) => re.test(label(x))); way.push(!l.length ? 'nothing read' : hid && !n ? `there at ${hid.cy}, wanted ${minY}-${maxY}` : label(l[Math.min(l.length - 1, 3)]).slice(0, 18)); if (n && scroll) { const m = (dump() ?? []).find((x) => re.test(label(x)) && Math.abs(x.cy - n.cy) < 3 && Math.abs(x.cx - n.cx) < 3); if (!m) { way.push('still gliding'); await sleep(500); continue; } } /* (tapped where it was seen, while the page still glided: a neighbour or nothing got the tap, 24 Dec) */ if (n) { tapNode(n); await sleep(2500); return; } if (scroll) { const now = l.map((x) => `${label(x)}@${x.cy}`).join('|'); if (i >= 22 || (l.length && now === before)) up = true; before = up ? '' : now; sh(up ? 'input swipe 540 900 540 1400 500' : 'input swipe 540 1600 540 900 400'); if (i >= 3 && maxY < 1e9) maxY = roomAbove(); } await sleep(1200); }
  console.log('on screen:', (dump() || []).map(label).filter(Boolean).slice(0, 30).join(' | ')); console.log('on the way:', way.join(' > ')); fail(String(re));
};
// The first visit's welcome, setup guide and tip never get into a picture (4c0): put away on Home, then back to the top.
const PROMPTS = /^(Welcome to FLACie|Setting up FLACie|This is your DJ|Got it)$/, prompt = () => (dump() || []).map(label).find((x) => PROMPTS.test(x));
const tidy = async () => {
  let down = 0; const see = (re) => (dump() || []).find((x) => re.test(label(x)) && x.cy > 150 && x.cy < 1950);
  for (let i = 0; i < 8; i++) {
    const n = see(/^(Got it|Done)$/); if (n) { tapNode(n); await sleep(900); continue; }
    if (!(dump() || []).some((x) => /^(Welcome to FLACie|Setting up FLACie|Your music|Getting new songs|Who can do what|The DJ and Alexa|Devices and Jams)$/.test(label(x)))) break;
    sh('input swipe 540 1500 540 900 400'); down++; await sleep(900);
  }
  for (let i = 0; i < down + 1; i++) { sh('input swipe 540 700 540 1700 250'); await sleep(500); }
  for (let i = 0; i < 12 && prompt(); i++) await sleep(1200);   // (the DJ's tip goes by itself)
};
const library = () => tap(/^(Library|Explore)$/, 1800);
// No picture in fallback colours (4d4): the app says in its log which colours each place stands in (ColourSignal.kt), and "cover" once its fade is over.
// Now Playing must be in its cover's; an older APK says nothing, which is noted.
const NOW_PLAYING = ['playing', 'says-chip'];
const inCoverColours = async () => {
  let at = {};
  for (const end = Date.now() + 40000; Date.now() < end; await sleep(400)) {
    at = {}; for (const m of sh('logcat -d -v raw -s FLACieColour:I', { quiet: true }).matchAll(/^([a-z-]+) (cover|last|default|none|gone) after (\d+) ms/gm)) at[m[1]] = m[2];
    if (Object.keys(at).length && !Object.values(at).some((v) => v === 'last' || v === 'default') && (!NOW_PLAYING.includes(PAGE) || at['now-playing'] === 'cover')) return;
  }
  if (!Object.keys(at).length) return console.log('note: this APK does not say when its colours are in (older than 4d4)');
  fail(`the cover's colours: ${JSON.stringify(at)}`);
};
// The first times' line about swiping is a prompt too: pressed away, or kept with --tip (to see where it stands)
const tipGone = async () => { if (process.argv.includes('--tip')) return; const n = (dump() || []), t = n.find((x) => /^Swipe sideways for/.test(label(x))), ok = t && n.find((x) => label(x) === 'OK' && Math.abs(x.cy - t.cy) < 120); if (ok) { tapNode(ok); await sleep(1200); } };
const atWidth = async () => { if (!WIDTH) return; const w = 1080, d = Math.round(w * 160 / WIDTH); process.on('exit', () => { sh('wm size reset; wm density reset', { quiet: true }); }); sh(`wm size ${w}x${Math.round(844 * d / 160)}; wm density ${d}`); await sleep(6000); await tipGone(); };
// the thing is found first, then pressed: reading the screen takes longer than the message lasts
const saying = async (re, press) => { await sleep(1500); await atWidth(); await inCoverColours(); const n = (dump() || []).filter((x) => re.test(label(x))).pop(); if (!n) fail(String(re)); press(n); await sleep(500); shot(path.join(arg('shots', '.'), 'phone.png')); console.log('done'); process.exit(0); };
const hold = (n) => sh(`input swipe ${n.cx} ${n.cy} ${n.cx} ${n.cy} 900`);
// Android's own clocks: when each frame was done, and when the last touch landed
const clocks = () => {
  const frames = () => sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => { const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','), at = h.indexOf('FrameCompleted'); return at < 0 ? [] : l.slice(1).map((r) => Number(r.split(',')[at]) / 1e6).filter((x) => x > 0 && x < 1e15); }).sort((x, y) => x - y);
  const touched = () => Number(/(\d+\.\d+).*input_interaction/.exec(sh('logcat -d -b events -v monotonic', { quiet: true }).split('\n').find((l) => /input_interaction/.test(l)) ?? '')?.[1] ?? NaN) * 1000, med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
  /** Of the frames done between two moments: what the app's own thread took (input, moving, laying out, writing the drawing down) and what drawing it took. */
  const work = (from, to) => { const rows = sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => { const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','); return h.includes('FrameCompleted') ? l.slice(1).map((r) => { const v = r.split(','); return Object.fromEntries(h.map((k, i) => [k, Number(v[i]) / 1e6])); }) : []; }).filter((x) => x.FrameCompleted > from && x.FrameCompleted < to && x.FrameCompleted < 1e15).sort((a, b) => a.FrameCompleted - b.FrameCompleted);
    const own = rows.map((x) => x.SyncQueued - x.HandleInputStart); return { own: Math.round(own.reduce((a, b) => a + b, 0)), firstOwn: Math.round(own[0] ?? 0), drawn: Math.round(rows.reduce((a, x) => a + x.FrameCompleted - x.SyncStart, 0)) }; };
  return { frames, touched, med, work };
};
// The Library's walk (4a3). Where the walk stands is checked before anything is measured: a swipe the emulator was too busy to send as a swipe arrives as a
// tap (23 Dec: it opened "All 11" and every later screen was the Playlists page)
const libraryWalk = async () => {
  const empty = PAGE === 'library-empty', long = PAGE === 'library-long';
  const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
  const at = (u, re) => u.find((x) => re.test(label(x)) && x.w > 40), texts = (u) => u.map(label).filter(Boolean).slice(0, 30).join(' | '), LEAD = long ? /^Songs For A Very Long.*, \d+ songs$/ : /^Late night drive, \d+ songs$/;
  const BOXES = /^(Liked songs|Recent|Mixes|New songs|Import music|Offline|Offline music|DAB radio|Stations from your music|Jams|Devices|Audio test|Retro|Artists|Albums|Songs|Genres|Jellyfin)$/;
  const size = () => { const u = dump() || []; return { u, w: Math.max(...u.map((x) => x.x2), 1), h: Math.max(...u.map((x) => x.y2), 1) }; };
  // on the Library tab with its heading in sight (the top of the page): a page opened by mistake is left, else the tab and the page scrolled down
  const home = async (what) => { let u = [];
    for (let i = 0; i < 9; i++) { u = dump() || []; if (u.some((x) => label(x) === 'Your library')) return true;
      if (u.some((x) => label(x) === 'Back')) { key('KEYCODE_BACK'); await sleep(1500); continue; }
      const tab = u.filter((x) => label(x) === 'Library').pop(); if (tab && i % 4 === 0) { tapNode(tab); await sleep(1500); continue; }
      const h = Math.max(...u.map((x) => x.y2), 1), w = Math.max(...u.map((x) => x.x2), 1); sh(`input swipe ${w >> 1} ${Math.round(h * .3)} ${w >> 1} ${Math.round(h * .8)} 600`); await sleep(900); }
    check(`${what}: the Library is on the screen`, false, texts(u)); pic(`lost-${what.replace(/\W+/g, '-')}`); return false; };
  // one step down the page, slowly enough to be a swipe; what it opened by mistake is closed
  const down = async (by = .3) => { const { w, h } = size(); sh(`input swipe ${w >> 1} ${Math.round(h * .7)} ${w >> 1} ${Math.round(h * (.7 - by))} 700`); await sleep(1100); const u = dump() || []; if (u.some((x) => label(x) === 'Back')) { console.log(`note: a swipe opened a page: ${texts(u)}`); key('KEYCODE_BACK'); await sleep(1500); return dump() || []; } return u; };
  await library(); await sleep(2500); await home('the start'); pic('phone'); const old = !empty && !at(dump() || [], LEAD) && !at(dump() || [], /^Liked songs$/);
  const sizes = [['412 dp', 420, '1.0'], ['320 dp', 540, '1.0'], ['320 dp, text 1.3', 540, '1.3'], ['a tablet, 720 dp', 240, '1.0'], ['on its side', 420, '1.0', '2400x1080']];
  for (const [what, d, f, screen] of sizes) {
    if (what !== '412 dp') { sh(`settings put system font_scale ${f}`); if (screen) sh(`wm size ${screen}`); sh(`wm density ${d}`); await sleep(6000); }
    const px = d / 160, n = what.replace(/\W+/g, '-'); if (!await home(what)) continue; pic(`top-${n}`);
    // down the whole page: every box is met, every row of them ends at the edge, nothing reaches past it
    const seen = new Set(), holes = new Set(), wide = new Set(); let band = null, lead = null, beside = [], under = null, was = '', u = dump() || [];
    for (let step = 0; step < (screen ? 30 : 14); step++) {
      const { w, h } = size(), boxes = u.filter((x) => BOXES.test(label(x)) && x.w > 100 * px && x.h >= 40 * px), rows = {};
      for (const b of boxes) { seen.add(label(b)); rows[b.y1] = Math.max(rows[b.y1] ?? 0, b.x2); if (b.y2 < h * .8 && b.y1 > 150) { const o = boxes.find((x) => x.y1 === b.y1 && x.y2 < h * .8 && b.h - x.h > 3 * px); if (o) holes.add(`${label(o)} is lower than ${label(b)}`); } }
      for (const [y, x] of Object.entries(rows)) if (Math.abs(w - 16 * px - x) > 6 * px) holes.add(`${boxes.filter((b) => b.y1 === Number(y)).map(label).join('+')} ends ${Math.round((w - x) / px)} dp from the edge`);
      for (const x of u.filter((y) => BOXES.test(label(y)))) if (x.x2 > w || x.x1 < 0) wide.add(label(x));
      const b = at(u, /^Liked songs$/); if (b && (!band || b.h > band.h)) band = b;
      const big = at(u, LEAD), k = u.filter((x) => /^(Kitchen|Long runs), \d+ songs$/.test(label(x)));
      if (big && big.y2 < h * .86 && (!lead || big.h > lead.h)) { lead = big; beside = k; pic(`lists-${n}`); }
      // (the others under it are met a step later where it ends at the foot of the screen: 320 dp with big letters, 5a7. Its lower edge and them, in one and the same reading)
      const met = k.filter((x) => x.w > 8 * px && x.h > 8 * px && x.x1 >= 0 && x.x2 <= w && x.x1 < w - 8 * px);   // (one past the end of the row is in the reading too, without a place of its own: on its side, 1 Jan)
      if (big && met.length && met.length > (under?.k.length ?? 0)) { under = { k: met, foot: big.y2 }; pic(`under-${n}`); }
      const now = u.map((x) => `${label(x)}${x.y1}`).join(); if (now === was) break; was = now; u = await down(); if (step === 3) pic(`mid-${n}`);
    }
    pic(`end-${n}`);
    if (old) continue;
    check(`${what}: the boxes are all there`, ['Recent', 'Mixes', 'DAB radio', 'Jams', 'Audio test', 'Artists', 'Genres', 'Jellyfin'].every((x) => seen.has(x)), [...seen].join(', '));
    check(`${what}: every row of boxes ends at the edge`, seen.size > 0 && !holes.size && !wide.size, [...holes, ...wide].join(', '));
    if (empty) check(`${what}: Liked songs is a box in words`, !!band && band.h < 110 * px * Number(f), band ? `${Math.round(band.w / px)}x${Math.round(band.h / px)} dp` : 'not there');
    else {
      check(`${what}: Liked songs is a wide box, not a tall one`, !!band && band.w >= (size().w - (screen ? 80 * px : 0)) * .8 && band.h <= 145 * px, band ? `${Math.round(band.w / px)}x${Math.round(band.h / px)} dp` : 'not there');
      // (under 1000 dp it stands across the page and the others under it, 4n5; beside each other on a wide one)
      if (size().w / px < 1000) check(`${what}: the first playlist stands across the page, the others under it`, !!lead && lead.w >= size().w - (screen ? 80 * px : 0) - 40 * px && !!under && under.k.every((x) => x.y1 >= under.foot), lead ? `${Math.round(lead.w / px)}x${Math.round(lead.h / px)} dp, ${under?.k.length ?? 0} under it, ${under?.k.map((x) => `${label(x)} from ${x.y1}`).join(', ')}, its foot at ${under?.foot}` : 'not there');
      else check(`${what}: the first playlist is as high as the two beside it`, !!lead && beside.length === 2 && Math.abs(Math.max(...beside.map((x) => x.y2)) - lead.y2) < 4 * px && Math.abs(Math.min(...beside.map((x) => x.y1)) - lead.y1) < 4 * px, lead ? `${Math.round(lead.w / px)}x${Math.round(lead.h / px)} dp, ${beside.length} beside it` : 'not there');
      if (long && lead && px <= 1.5) { const k = beside.length ? Math.max(...beside.map((x) => x.x2)) : lead.x2, w = size().w; check(`${what}: three playlists fill the row`, Math.abs(w - 16 * px - k) < 6 * px, `${Math.round((w - k) / px)} dp left`); }
    }
    if (what !== '412 dp') { sh('settings put system font_scale 1.0'); sh('wm size reset'); sh('wm density reset'); await sleep(4000); }
  }
  sh('settings put system font_scale 1.0'); sh('wm size reset'); sh('wm density reset'); await sleep(3000);
  if (empty) { await home('empty'); let u = dump() || [], said = false; for (let i = 0; i < 6 && !(said = u.some((x) => /^None yet\./.test(label(x)))); i++) u = await down(); check('no playlists: one line says how to make one', said, texts(u)); }
  else if (!old) {
    if (await home('two boxes')) { await tap(/^Liked songs$/, 200); check('Liked songs opens', (dump() || []).some((x) => /^Shuffle$/.test(label(x)))); }
    if (await home('the big playlist')) { for (let i = 0; i < 4 && !(at(dump() || [], LEAD)?.y2 < size().h * .86); i++) await down(.2); await tap(LEAD, 200); check('the big playlist opens', (dump() || []).some((x) => /^(Edit|Play)$/.test(label(x)))); }
    // no connection: the app started again without one still shows the page, its boxes and its covers
    sh('cmd connectivity airplane-mode enable', { quiet: true });
    try { await sleep(2500); sh(`am force-stop ${PKG}`); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(12000);
      const tab = (dump() || []).filter((x) => label(x) === 'Library').pop(); if (tab) { tapNode(tab); await sleep(3000); }
      if (await home('no connection')) { pic('offline'); const u = dump() || []; check('no connection: Liked songs and the boxes are there', !!at(u, /^Liked songs$/) && !!at(u, /^Mixes$/), texts(u)); await down(.4); pic('offline-lists'); check('no connection: the playlists are there', (dump() || []).some((x) => /, \d+ songs$/.test(label(x))), texts(dump() || [])); } }
    finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); }
  }
  console.log(ok ? `${PAGE}: all passed` : `${PAGE}: FAILED`); process.exit(ok ? 0 : 1);
};
const go = {
  // the top of Home, once the circle selector is there: Quick picks are worked out as the app starts, so it is started again
  home: async () => { for (let i = 0; i < 24; i++) { if ((dump() || []).some((x) => /^(Quick picks|Playlists)$/.test(label(x)) && x.cy > 150 && x.cy < 900)) return; if (i === 5 || i === 14) { sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(8000); } sh('input swipe 540 700 540 1500 250'); await sleep(1500); } fail('the circle selector on Home'); }, library,
  // Home's rows under the picks: down until a shelf's own line is in the upper half
  shelves: async () => { for (let i = 0; i < 12; i++) { const n = dump()?.find((x) => /^(Mixes for you|Radio)$/.test(label(x)) && x.cy < 1100 && x.cy > 150); if (n) return; sh('input swipe 540 1500 540 1000 500'); await sleep(900); } fail('a shelf on Home'); },
  songs: async () => { await library(); await tap(/^Songs$/, 300, 2050, true); }, albums: async () => { await library(); await tap(/^Albums$/, 300, 2050, true); }, artists: async () => { await library(); await tap(/^Artists$/, 300, 2050, true); },
  album: async () => { await go.albums(); await tap(/Album \d+/, 600); }, artist: async () => { await go.artists(); await tap(/Artist \d+/, 600); },
  playlist: async () => { await library(); await tap(/^Late night drive/, 300); },
  // a song playing and another album open: the page in its own cover's colour, the bar in the song's
  albumplaying: async () => { await go.songs(); await tap(/^Song \d+$/, 500, 1850); await sleep(2500); await go.albums(); sh('input swipe 540 1500 540 700 400'); await sleep(1200); await tap(/Album \d+/, 600, 1700); },
  radio: async () => { await library(); await tap(/^DAB radio$/, 300, 2050, true); await waitUi((x) => x.some((y) => /^Popular/.test(label(y))), 20000, 900); await sleep(4000); },
  liked: async () => { await library(); await tap(/^(Liked songs|Favou?rites)$/, 300, 2050, true); },
  // the Library (4a3): covers where the music is, every row full, the first playlist big; on five screens, then two boxes opened and with no connection.
  // library-empty: an account with nothing in it; library-long: three playlists, the first with a very long name (few ones fill a wide screen's row)
  'library-page': async () => libraryWalk(), 'library-empty': async () => libraryWalk(), 'library-long': async () => libraryWalk(),
  // how fast the Library opens from Home and how it scrolls, 10,000 songs (the same walk on the app before and after says whether a change cost time)
  'library-speed': async () => {
    const { frames, touched, med } = clocks(), tab = () => (dump() || []).filter((x) => /^(Home|Library)$/.test(label(x))), at = (l) => tab().find((x) => label(x) === l);
    await library(); await sleep(8000); shot(path.join(arg('shots', '.'), 'phone.png'));
    const home = at('Home'), lib = at('Library'); if (!home || !lib) fail('the tabs'); const first = [], still = [];
    for (let i = 0; i < 11; i++) { tapNode(home); await sleep(2500); tapAt(540, 20); await sleep(400); /* the status bar: Android writes a touch down only when it goes to another window than the last one, and both tabs are in FLACie's (nothing was measured, 51441352955) */ sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); tapNode(lib); await sleep(2800); const t = touched(), f = frames().filter((x) => x > t && x < t + 2500); if (f.length && i > 1) { first.push(Math.round(f[0] - t)); still.push(Math.round(f.at(-1) - t)); } }
    console.log(`opening: first answer ${med(first)} ms (${first.join(', ')}), standing still ${med(still)} ms (${still.join(', ')})`);
    const janky = [], p90 = [], p99 = [], count = [];
    for (let k = 0; k < 4; k++) { sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); for (const [y1, y2] of [[1700, 700], [1700, 700], [1700, 700], [700, 1700], [700, 1700], [700, 1700]]) { sh(`input swipe 540 ${y1} 540 ${y2} 500`); await sleep(300); } await sleep(700);
      if ((dump() || []).some((x) => label(x) === 'Back')) { key('KEYCODE_BACK'); await sleep(1500); continue; }
      const g = sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }), n = (re) => Number(re.exec(g)?.[1] ?? NaN); if (k > 0) { count.push(n(/Total frames rendered: (\d+)/)); janky.push(n(/Janky frames: \d+ \(([\d.]+)%/)); p90.push(n(/90th percentile: (\d+)ms/)); p99.push(n(/99th percentile: (\d+)ms/)); } }
    console.log(`scrolling: janky ${med(janky)} % (${janky.join(', ')}), 90th ${med(p90)} ms (${p90.join(', ')}), 99th ${med(p99)} ms (${p99.join(', ')}), frames ${count.join(', ')}`);
    if (!(med(count) > 0)) console.log('what Android says of it:', sh('logcat -d -b events,system', { quiet: true }).split('\n').filter((l) => /am_(proc_died|kill|crash|anr|low_memory)|lowmemorykiller|app\.flacie.*(died|killed|has died|ANR)/i.test(l)).slice(-12).join('\n'));
    if (!(med(count) > 0)) console.log('FAIL the scrolling was not measured:', JSON.stringify(sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).slice(0, 300)));   // it said "passed" with no number at all (23 Dec)
    process.exit(first.length && med(count) > 0 ? 0 : 1);
  },
  // the same for Home (4e8): opened from the Library's tab, then scrolled
  'home-speed': async () => {
    const { frames, touched, med, work } = clocks(), tab = () => (dump() || []).filter((x) => /^(Home|Library)$/.test(label(x))), at = (l) => tab().find((x) => label(x) === l);
    await library(); await sleep(3000); { const h = at('Home'); if (h) tapNode(h); } await sleep(8000); shot(path.join(arg('shots', '.'), 'phone.png'));
    const home = at('Home'), lib = at('Library'); if (!home || !lib) fail('the tabs'); const first = [], still = [], own = [], drawn = [], n0 = [];
    for (let i = 0; i < 11; i++) { tapNode(lib); await sleep(2500); tapAt(540, 20); await sleep(400); /* the status bar: Android writes a touch down only when it goes to another window than the last one, and both tabs are in FLACie's (nothing was measured, 51441352955) */ sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); tapNode(home); await sleep(2800); const t = touched(), f = frames().filter((x) => x > t && x < t + 2500); if (f.length && i > 1) { first.push(Math.round(f[0] - t)); still.push(Math.round(f.at(-1) - t)); const w = work(t, t + 2500); own.push(w.own); drawn.push(w.drawn); n0.push(w.firstOwn); } }
    // (the app's own work and the drawing apart: the emulator draws without a graphics card, a phone has one, 24 Dec)
    console.log(`opening, the app's own work: first frame ${med(n0)} ms (${n0.join(', ')}), all frames ${med(own)} ms (${own.join(', ')}); drawing, all frames ${med(drawn)} ms (${drawn.join(', ')})`);
    console.log(`opening: first answer ${med(first)} ms (${first.join(', ')}), standing still ${med(still)} ms (${still.join(', ')})`);
    const janky = [], p90 = [], p99 = [], count = [];
    for (let k = 0; k < 4; k++) { sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); for (const [y1, y2] of [[1700, 700], [1700, 700], [1700, 700], [700, 1700], [700, 1700], [700, 1700]]) { sh(`input swipe 540 ${y1} 540 ${y2} 500`); await sleep(300); } await sleep(700);
      if ((dump() || []).some((x) => label(x) === 'Back')) { key('KEYCODE_BACK'); await sleep(1500); continue; }
      const g = sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }), n = (re) => Number(re.exec(g)?.[1] ?? NaN); if (k > 0) { count.push(n(/Total frames rendered: (\d+)/)); janky.push(n(/Janky frames: \d+ \(([\d.]+)%/)); p90.push(n(/90th percentile: (\d+)ms/)); p99.push(n(/99th percentile: (\d+)ms/)); } }
    console.log(`scrolling: janky ${med(janky)} % (${janky.join(', ')}), 90th ${med(p90)} ms (${p90.join(', ')}), 99th ${med(p99)} ms (${p99.join(', ')}), frames ${count.join(', ')}`);
    if (!(med(count) > 0)) console.log('what Android says of it:', sh('logcat -d -b events,system', { quiet: true }).split('\n').filter((l) => /am_(proc_died|kill|crash|anr|low_memory)|lowmemorykiller|app\.flacie.*(died|killed|has died|ANR)/i.test(l)).slice(-12).join('\n'));
    if (!(med(count) > 0)) console.log('FAIL the scrolling was not measured:', JSON.stringify(sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).slice(0, 300)));   // it said "passed" with no number at all (23 Dec)
    process.exit(first.length && med(count) > 0 ? 0 : 1);
  },
  // the visualisers (4d6): the wall, the breathing cover's switch, one opened with it and one without, and it is remembered after a restart
  visuals: async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const sw = () => (dump() || []).find((x) => /^Breathing cover/.test(label(x)) && x.y2 - x.y1 < 260), hold = async () => { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); },
      // (graphs that move are never still, and the screen is only read when it is: on GitHub's emulator every reading came back empty. The picture is taken live, the reading paused, 23 Dec)
      live = async (n) => { key('KEYCODE_MEDIA_PLAY'); await sleep(2500); pic(n); await hold(); },
      wall = async (...names) => { /* (paused while the button is looked for: at 720 dp every reading of the moving page came back empty, 24 Dec) */ /* (by its whole name, wherever it stands: from 720 dp the page is two columns and the tabs are at its top, 24 Dec) */ await hold(); await tap(/^Visual(s|isers)$/, 150); key('KEYCODE_MEDIA_PLAY'); await sleep(3000); names.forEach(pic); await hold(); };
    await go.playing(); await wall('phone', 'wall');
    const old = !sw(), first = sw();
    if (!old) { check('the switch is there and on', /, on$/i.test(label(first)), label(first)); check('it is a small one', first.y2 - first.y1 <= 190, `${first.y2 - first.y1} px high`); }
    await tap(/^Ribbons$/, 200, 1700); await live('ribbons'); if (old) process.exit(0);
    check('Ribbons opens with it', (dump() || []).some((x) => /^Ribbons\./.test(label(x)))); key('KEYCODE_BACK'); await sleep(1500);
    tapNode(sw()); await sleep(1500); pic('wall-off'); check('a tap switches it off', /, off$/i.test(label(sw() || {}))); await tap(/^Ribbons$/, 200, 1700); await live('ribbons-off'); key('KEYCODE_BACK'); await sleep(1200);
    sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000); await go.playing(); await wall(); /* (the screen is read until the switch is in it: one empty reading was taken for on, 24 Dec) */ await waitUi(() => !!sw(), 12000, 700); const kept = sw(); check('off is remembered', /, off$/i.test(label(kept || {})), kept ? label(kept) : 'no switch'); if (kept) tapNode(kept); await sleep(1200); check('and on again', /, on$/i.test(label(sw() || {})));
    for (const [d, w, f] of [[540, 320, '1.3'], [240, 720, '1.0']]) { sh(`am force-stop ${PKG}`); sh(`settings put system font_scale ${f}`); sh(`wm density ${d}`); await sleep(4000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000); /* FLACie closed first: GitHub's emulator itself stops when the screen changes size under the running graphs (23 Dec, six times) */ await go.playing(); await wall(`wall-${w}`); const n = sw(); check(`${w} dp, text ${f}: the switch is whole`, !!n && n.x1 >= 0 && n.y1 > 0, n ? `${n.x1},${n.y1}-${n.x2},${n.y2}` : 'not there'); }
    sh('settings put system font_scale 1.0'); sh('wm density reset'); console.log(ok ? 'visuals: all passed' : 'visuals: FAILED'); process.exit(ok ? 0 : 1);
  },
  // a song's menu (4d7): the short one and More on five screens, the rows of a song with a very long name, no connection, and how fast it opens (Android's own clocks)
  'song-menu': async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const SHORT = [/^Play next$/, /^Add to queue$/, /^Liked?$/, /^Add to playlist$/, /^Go to artist$/, /^Go to album$/, /^Share$/, /^More for this song$/], REST = [/^Start a radio/, /^Rate$/, /^Not for me$/, /^Song info$/];
    const LONG = /^(Smack That|The Boy Is Mine|Everything Now|Stop Making)/, mores = () => (dump() || []).filter((x) => /^More (options )?for /.test(label(x)) && x.w > 20).sort((a, b) => a.cy - b.cy);
    const open = async (long) => { for (let i = 0; i < 8; i++) { const h = Math.max(...(dump() || []).map((x) => x.y2), 1), all = mores().filter((x) => x.cy > h * 0.2 && x.cy < h * 0.85), m = long ? all.find((x) => LONG.test(label(x).replace(/^More (options )?for /, ''))) : all[0]; if (m) { tapNode(m); await sleep(1800); return label(m); } if (long) sh('input swipe 540 1500 540 900 400'); else if (i > 1) sh(`input swipe 540 ${Math.round(h * .7)} 540 ${Math.round(h * .45)} 500`);   /* on its side the page's top fills the screen: down to a row */ await sleep(1000); } pic('no-more'); console.log('on the screen:', (dump() || []).map(label).filter(Boolean).slice(0, 14).join(' | ')); fail('a song with More'); };
    // (the swipe starts on the rows: More under them stands still, and on a phone on its side it began there, so nothing moved, 23 Dec)
    // every row of [res] is there, whole, inside the screen and clear of the phone's own bar, after a scroll where the sheet is longer than the screen
    const whole = async (name, res) => { const seen = new Set(), bad = []; for (let k = 0; k < 7; k++) { const u = dump() || [], h = Math.max(...u.map((x) => x.y2)), w = Math.max(...u.map((x) => x.x2)); for (const re of res) for (const x of u.filter((y) => re.test(label(y)))) { if (x.x1 < 0 || x.x2 > w) bad.push(`${label(x)} ${x.x1}-${x.x2} of ${w}`); if (x.y2 <= h - 30 && x.h > 20) seen.add(String(re)); } if (seen.size === res.length) break; const m = u.find((x) => /^More for this song$/.test(label(x)) && x.cy > h / 2) /* (the still row at the foot, not the title of the next step: on its side it swiped on the header and nothing moved, 24 Dec) */, from = m ? Math.min(h * 0.8, m.y1 - 60 * h / 1080) : h * 0.8; sh(`input swipe ${w >> 1} ${Math.round(from)} ${w >> 1} ${Math.round(from - h * 0.3)} 400`); await sleep(1000); }
      check(`${name}: every row whole`, seen.size === res.length && !bad.length, [...res.filter((r) => !seen.has(String(r))).map((r) => `missing ${r}`), ...bad].join(', ')); };
    const away = async () => { for (let i = 0; i < 4 && (dump() || []).some((x) => /^(Play next|Start a radio.*|More for this song|MusicBrainz match)$/.test(label(x))); i++) { key('KEYCODE_BACK'); await sleep(1200); } };
    await go.songs(); await sleep(3000);
    const { frames, touched, med } = clocks();
    await open(); pic('phone'); pic('short'); const old = !(dump() || []).some((x) => /^More for this song$/.test(label(x))); key('KEYCODE_BACK'); await sleep(1200);
    const b = mores().find((x) => x.cy > 500 && x.cy < 1700), first = [], still = [];
    for (let i = 0; i < 9; i++) { sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); tapNode(b); await sleep(1300); const t = touched(), f = frames().filter((x) => x > t && x < t + 1200); if (f.length) { first.push(Math.round(f[0] - t)); still.push(Math.round(f.at(-1) - t)); } key('KEYCODE_BACK'); await sleep(900); }
    console.log(`opening: first answer ${med(first)} ms (${first.join(', ')}), standing still ${med(still)} ms (${still.join(', ')})`);
    if (old) { await open(true); pic('long'); process.exit(0); }
    await open(); await tap(/^More for this song$/); pic('more'); await away();
    // a radio starts at once, as on the web: it plays and the page stays (23 Dec)
    { await open(); await tap(/^More for this song$/); await tap(/^Start a radio/); let on = false; for (let i = 0; i < 30 && !on; i++) { on = mediaSession().state === 3; if (!on) await sleep(500); } const u = dump() || []; check('Start a radio plays, and the page stays', on && u.some((x) => /^Songs$/.test(label(x))), u.map(label).filter(Boolean).slice(0, 10).join(' | ')); pic('radio'); key('KEYCODE_MEDIA_PAUSE'); await sleep(1200); await away(); }
    const name = await open(true); pic('long'); check('a very long name: its menu says the whole name', (dump() || []).some((x) => name.endsWith(label(x)) && label(x).length > 20), name); await whole('a very long name', SHORT); await away();
    sh('cmd connectivity airplane-mode enable', { quiet: true }); await sleep(2500);
    try { await open(); pic('offline'); await whole('no connection', SHORT); await tap(/^More for this song$/); await whole('no connection, More', REST); pic('offline-more'); if ((dump() || []).some((x) => /^Fix the match$/.test(label(x)))) { await tap(/^Fix the match$/); await sleep(4000); pic('offline-match'); console.log('no connection, Fix the match says:', (dump() || []).map(label).filter(Boolean).slice(0, 12).join(' | ')); } }
    finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); } await sleep(2500); await away();
    for (const [what, d, f, size] of [['320 dp, text 1.3', 540, '1.3'], ['360 dp', 480, '1.0'], ['a tablet, 720 dp', 240, '1.0'], ['on its side', 420, '1.0', '2400x1080']]) {
      sh(`settings put system font_scale ${f}`); if (size) sh(`wm size ${size}`); sh(`wm density ${d}`); await sleep(5000); await away(); await open(); const n = what.replace(/\W+/g, '-'); pic(`fit-${n}`); { const u = dump() || [], m = u.find((x) => /^More for this song$/.test(label(x))), h = Math.max(...u.map((x) => x.y2)); check(`${what}: More for this song in sight as it opens`, !!m && m.h > 20 && m.y2 <= h, m ? `${m.y1}-${m.y2} of ${h}` : 'not there'); } await whole(what, SHORT); await tap(/^More for this song$/); pic(`fit-${n}-more`); await whole(`${what}, More`, REST); await away(); }
    sh('settings put system font_scale 1.0'); sh('wm size reset'); sh('wm density reset'); console.log(ok ? 'song-menu: all passed' : 'song-menu: FAILED'); process.exit(ok ? 0 : 1);
  },
  // Liked songs (4e0, 4e1): its cover, title, buttons and first songs on five screens, and scrolled down, where the colour runs on
  'liked-page': async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    await go.liked(); await sleep(2500); await inCoverColours(); pic('phone');
    for (const [what, d, f, size] of [['412 dp', 420, '1.0'], ['320 dp, text 1.3', 540, '1.3'], ['a tablet, 720 dp', 240, '1.0'], ['on its side', 420, '1.0', '2400x1080']]) {
      if (what !== '412 dp') { sh(`settings put system font_scale ${f}`); if (size) sh(`wm size ${size}`); sh(`wm density ${d}`); await sleep(5000); }
      const n = what.replace(/\W+/g, '-'), u = dump() || [], w = Math.max(...u.map((x) => x.x2)), h = Math.max(...u.map((x) => x.y2)), at = (re) => u.find((x) => re.test(label(x)) && x.w > 20), play = at(/^Play$/), title = at(/^Liked songs$/); pic(`liked-${n}`);
      check(`${what}: it is Liked songs, its name and Play whole on the first screen`, !!title && !!play && play.x1 >= 0 && play.x2 <= w && play.y2 <= h, `${title ? 'name' : 'no name'}, ${play ? `Play ${play.x1},${play.y1}-${play.x2},${play.y2} of ${w}x${h}` : `no Play: ${u.map(label).filter(Boolean).slice(0, 12).join(' | ')}`}`);
      check(`${what}: Play is one of the four squares, easy to hit (4i6)`, !!play && Math.abs(play.w - play.h) <= 3 && play.w >= 48 * d / 160, play ? `${Math.round(play.w / d * 160)} x ${Math.round(play.h / d * 160)} dp` : 'no Play');
      { const b = [at(/^Shuffle$/), at(/^More$/)]; check(`${what}: Shuffle and More are two small icons in one row under the name, whole`, !!title && b.every((x) => x && x.w <= 60 * d / 160 && x.y1 >= title.y2 - 4 && x.y2 <= h) && Math.abs(b[0].cy - b[1].cy) < 4 && u.some((x) => /^16\ssongs/.test(label(x))), b.map((x) => x ? `${x.x1},${x.y1}-${x.x2},${x.y2}` : 'none').join(' ')); }   // (4h7: on its side it had a wide Shuffle and a heart with no words)
      // after a narrow screen the rows on a wide one have their album again, and their tags keep off the times (23 Dec)
      if (/tablet/.test(what)) { const subs = u.map(label).filter((t) => /^Artist \d+/.test(t)), time = u.filter((x) => /^\d+:\d\d$/.test(label(x)) && x.x1 > w * .5), gaps = time.map((t) => t.x1 - Math.max(...u.filter((x) => /^(Jellyfin|FLAC|MP3|Hi-Res)$/.test(label(x)) && Math.abs(x.cy - t.cy) < 20).map((x) => x.x2)));
        check(`${what}: every row says its album`, subs.length > 4 && subs.every((t) => /Album/.test(t)), subs.filter((t) => !/Album/.test(t)).join(', ')); check(`${what}: the tags keep off the times`, time.length > 4 && gaps.every((g) => g >= 8 * d / 160 - 1), gaps.join(' ')); }
      for (let i = 0; i < 2; i++) { sh(`input swipe ${Math.round(w * .6)} ${Math.round(h * .75)} ${Math.round(w * .6)} ${Math.round(h * .35)} 500`); await sleep(900); } pic(`liked-${n}-down`);
      for (let i = 0; i < 4; i++) { sh(`input swipe ${Math.round(w * .6)} ${Math.round(h * .4)} ${Math.round(w * .6)} ${Math.round(h * .8)} 300`); await sleep(500); }
      if (what !== '412 dp') { sh('settings put system font_scale 1.0'); sh('wm size reset'); sh('wm density reset'); await sleep(3500); }
    }
    // the top is one picture that folds into the bar and has no press of its own (4x6, 4y7): the round button plays, and pressed again it pauses
    { const u = dump() || [], play = u.find((x) => /^Play$/.test(label(x)) && x.w > 20), on = () => mediaSession().state === 3, until = async (yes) => { for (let i = 0; i < 24 && on() !== yes; i++) await sleep(500); return on() === yes; };
      const press = play && `input tap ${Math.round(play.cx)} ${Math.round(play.cy)}`; if (press) sh(press); check('Play plays', !!play && await until(true)); await sleep(1500); pic('liked-plays');
      // (while something moves the screen is not always read at the first try; what was there instead is said)
      let there = []; for (let i = 0; i < 6 && !there.some((x) => /^Pause$/.test(label(x))); i++) { there = (dump() || []).filter((x) => play && Math.abs(x.cx - play.cx) < 8 && Math.abs(x.cy - play.cy) < 8); if (!there.length) await sleep(700); }
      check('Play says Pause while it plays', there.some((x) => /^Pause$/.test(label(x))), there.map(label).join(' | ')); if (press) sh(press); check('the same button pauses', !!play && await until(false)); }
    console.log(ok ? 'liked-page: all passed' : 'liked-page: FAILED'); process.exit(ok ? 0 : 1);
  },
  // what the page tops keep in More (4e9): every control the old top had, on the page and in the bar once it is scrolled; an empty playlist, a slow server and
  // none at all; and how fast an album opens and a playlist scrolls. With --old both numbers come from one emulator; the old app stops after them.
  'top-more': async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const { frames, touched, med } = clocks(), texts = () => (dump() || []).map(label).filter(Boolean), at = (re, u = dump() || []) => u.find((x) => re.test(label(x)) && x.w > 20);
    const onPage = (t = 15000) => waitUi((n) => n.some((x) => /^Back$/.test(label(x))) && n.some((x) => /^Shuffle$/.test(label(x)) && x.w > 20), t, 600);
    // (a page opened before keeps its place: back to its top, or the bar stands where the icons are looked for, 24 Dec)
    // (only when the top is out of sight, and slowly: quick swipes for nothing on a busy emulator arrived as a tap where they ended, and song 7 played, 24 Dec)
    const topInSight = () => (dump() || []).some((x) => /^Shuffle$/.test(label(x)) && x.w > 20 && x.cy > 300);
    const list = async (re, asIs = false) => { await library(); await tap(re, 300, 1e9, true); if (!await waitUi((n) => n.some((x) => /^Back$/.test(label(x))) && n.some((x) => /^Song \d+$/.test(label(x))), 15000, 600)) return null; for (let i = 0; i < 5 && !asIs && !topInSight(); i++) { sh('input swipe 540 900 540 1700 700'); await sleep(900); } return onPage(); };
    const leave = async () => { for (let i = 0; i < 5 && !(dump() || []).some((x) => /^(Library|Explore)$/.test(label(x)) && x.cy > 1800); i++) { key('KEYCODE_BACK'); await sleep(1200); } };
    // opening: from the touch to the first frame and to the last one, the first two rounds left out
    await go.albums(); await sleep(4000); const tile = (await waitUi((n) => n.some((x) => /Album \d+/.test(label(x)) && x.cy > 600), 10000, 700))?.find((x) => /Album \d+/.test(label(x)) && x.cy > 600); if (!tile) fail('an album');
    const first = [], still = []; let drew = '';
    for (let i = 0; i < 9; i++) { sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); tapNode(tile); await sleep(2200); const t = touched(), f = frames().filter((x) => x > t && x < t + 2000); if (i > 1 && f.length) { first.push(Math.round(f[0] - t)); still.push(Math.round(f.at(-1) - t)); drew = f.map((x) => Math.round(x - t)).join(' '); } if (!i && !await onPage()) fail('the album page'); key('KEYCODE_BACK'); await sleep(1600); }
    console.log(`MEASURE opening an album: first answer ${med(first)} ms (${first.join(', ')}), standing still ${med(still)} ms (${still.join(', ')})`); check('the opening was measured', first.length > 3);
    // (what keeps a page drawing is seen in when its frames come: each half second, a song that plays; all the time, something that moves)
    console.log(`  the last opening's frames at ${drew} ms; animations ${String(sh('settings get global animator_duration_scale', { quiet: true })).trim()}, playing ${/state=PlaybackState \{state=(PLAYING|3)/.test(String(sh('dumpsys media_session', { quiet: true })))}`);
    if (!await list(/^Late night drive/)) fail('the playlist'); await sleep(2500); pic('phone');
    const janky = [], p90 = [], count = [];
    for (let k = 0; k < 5; k++) { sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); for (const [y1, y2] of [[1600, 700], [1600, 700], [700, 1600], [700, 1600]]) { sh(`input swipe 540 ${y1} 540 ${y2} 400`); await sleep(300); } await sleep(600); const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }), n = (re) => Number(re.exec(g)?.[1] ?? NaN); if (k) { count.push(n(/Total frames rendered: (\d+)/)); janky.push(n(/Janky frames: \d+ \(([\d.]+)%/)); p90.push(n(/90th percentile: (\d+)ms/)); } }
    console.log(`MEASURE scrolling a playlist: janky ${med(janky)} % (${janky.join(', ')}), 90th ${med(p90)} ms (${p90.join(', ')}), frames ${count.join(', ')}`); check('the scrolling was measured', med(count) > 0);
    { const p = at(/^Play$/), s = at(/^Shuffle$/); if (!p || !s || Math.abs(p.w - p.h) > 4 || p.y2 > s.y2 + 200) { console.log('the old top: only its numbers'); process.exit(ok ? 0 : 1); } }
    // every row of the sheet, read down to its foot
    const sheet = async () => { const all = new Set(); for (let i = 0; i < 4; i++) { const u = texts(), n = all.size; u.forEach((x) => all.add(x)); if (i && all.size === n) break; sh('input swipe 540 1900 540 1300 400'); await sleep(900); } return [...all]; };
    const shut = async () => { for (let i = 0; i < 3 && (dump() || []).some((x) => /^(Play next|Add to queue)/.test(label(x))); i++) { key('KEYCODE_BACK'); await sleep(1200); } };
    const holds = (name, seen, want) => check(name, want.every((r) => seen.some((x) => r.test(x))), want.filter((r) => !seen.some((x) => r.test(x))).map((r) => `missing ${r}`).join(', ') || want.length + ' of ' + want.length);
    const BOTH = [/^Play next/, /^Add to queue/, /^Start a radio/], KEEP = /^Save offline/, EDIT = /^Edit/;
    const PAGES = [['playlist', async () => {}, [...BOTH, KEEP, EDIT]], ['album', async () => { await go.albums(); await tap(/Album \d+/, 600); await onPage(); }, [...BOTH, KEEP]], ['artist', async () => { await go.artists(); await tap(/Artist \d+/, 600); await onPage(); }, BOTH]];
    for (const [page, open, want] of PAGES) {
      await open(); await sleep(1500);
      for (let i = 0; i < 3; i++) { sh('input swipe 540 900 540 1700 300'); await sleep(400); }
      const m = at(/^More$/); if (!m) { check(`${page}: More is there`, false, texts().slice(0, 20).join(' | ')); await leave(); continue; }
      tapNode(m); await sleep(1800); pic(`${page}-more`); holds(`${page}: More holds the rest`, await sheet(), want); await shut();
      for (let i = 0; i < 3; i++) { sh('input swipe 540 1700 540 700 350'); await sleep(600); } await sleep(800); const u = dump() || [], bar = u.find((x) => /^More$/.test(label(x)) && x.cy < 420);
      // an artist of a few songs is too short to scroll its cover away: its icons are still in sight then
      if (!bar) { check(`${page}: scrolled, More is in the bar, or the icons still in sight`, page !== 'playlist' && u.some((x) => /^Shuffle$/.test(label(x)) && x.w > 20)); pic(`${page}-down`); await leave(); continue; }
      pic(`${page}-down`); tapNode(bar); await sleep(1800); pic(`${page}-bar-more`); holds(`${page}: scrolled, the bar's More holds all of them, Shuffle and Share too`, await sheet(), [...want, /^Shuffle$/, /^Share$/]); await shut(); await leave();
    }
    // an empty playlist says what to do, with nothing to press that does nothing
    await library(); await tap(/^Nothing yet/, 300, 1e9, true); const none = await waitUi((n) => n.some((x) => /^Nothing in this playlist yet/.test(label(x))), 12000, 700); pic('empty');
    check('an empty playlist: its name and what to do are there', !!none && none.some((x) => /^Nothing yet$/.test(label(x))) && none.some((x) => /^Find songs to add$/.test(label(x))), texts().slice(0, 14).join(' | ')); await leave();
    const whole = (u) => !!u && [/^Play$/, /^Shuffle$/, /^Share$/, /^More$/].every((r) => u.some((x) => r.test(label(x)) && x.w > 20));
    // left while it was scrolled down and opened again: from the top, with its cover and buttons (it began where it was left, 24 Dec)
    check('opened again, the playlist starts at its top', whole(await list(/^Late night drive/, true)), texts().slice(0, 12).join(' | ')); pic('again'); await leave();
    await fetch(`${MOCK}/__profile?name=slow`); check('a slow server: the playlist opens with its whole top', whole(await list(/^Late night drive/))); pic('slow'); await leave(); await fetch(`${MOCK}/__profile?name=fast`);
    sh('cmd connectivity airplane-mode enable', { quiet: true }); await sleep(3000);
    try { check('no connection: the playlist opens with its whole top', whole(await list(/^Late night drive/))); pic('offline'); tapNode(at(/^Play$/)); await sleep(4000); pic('offline-play'); console.log('no connection, Play pressed:', texts().slice(0, 30).join(' | ')); check('no connection: the page stands after Play', texts().includes('Shuffle')); }
    finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); }
    await sleep(6000); { const p = at(/^(Play|Pause)$/); if (p && label(p) === 'Play') tapNode(p); check('and once it is back the cover plays', !!await waitUi((n) => n.some((x) => /^Pause$/.test(label(x)) && x.cy < 1200), 25000, 900)); pic('back'); }
    console.log(ok ? 'top-more: all passed' : 'top-more: FAILED'); process.exit(ok ? 0 : 1);
  },
  // the top of an album, an artist and a playlist. 4e9: the cover is Play; Shuffle, Share and More are icons under the name. 4a4, 4a5: where the
  // window is wide the header is bigger, the covers lie across the top, and the first song starts no lower (MEASURE lines, compared with a run before).
  // Playlists of one, two and several albums and one with a very long name, on five screens
  'long-play': async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const SCREENS = [['412 dp', 420, '1.0'], ['320 dp, text 1.3', 540, '1.3'], ['a tablet, 720 dp', 240, '1.0'], ['on its side', 420, '1.0', '2400x1080'], ['a tablet on its side', 240, '1.0', '2400x1080']];
    const reset = async () => { sh('settings put system font_scale 1.0'); sh('wm size reset'); sh('wm density reset'); await sleep(3500); };
    let title = '';
    const openTile = async (re) => { const n = await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > 600), 8000, 800); title = n ? label(n.find((y) => re.test(label(y)) && y.cy > 600)) : ''; await tap(re, 600); };
    // (the page still moved under the tap and another list opened: its own name on top says it is the right one, 24 Dec)
    const list = (re, name) => async () => { title = name; for (let i = 0; i < 4; i++) { await library(); await tap(re, 300, 1e9, true); const n = await waitUi((x) => x.some((y) => /^Back$/.test(label(y))) && x.some((y) => label(y).startsWith(name.split(',')[0]) && y.y1 < 1000), 9000, 700); if (n) return; key('KEYCODE_BACK'); await sleep(1500); } fail('the list ' + name); };
    const PAGES = [['album', async () => { await go.albums(); await openTile(/Album \d+/); }], ['artist', async () => { await go.artists(); await openTile(/Artist \d+/); }],
      ['playlist', list(/^Late night drive/, 'Late night drive')], ['one-album', list(/^One record/, 'One record')], ['two-albums', list(/^Two of a kind/, 'Two of a kind')], ['long-name', list(/^Songs for a very long/, LONG_LIST)]];
    // --only album,artist,playlist: all six on five screens take just about the half hour a walk gets, and on 24 Dec it was stopped at the fifth with nothing wrong. Two walks side by side
    const only = arg('only', '').split(',').filter(Boolean), wrong = only.filter((o) => !PAGES.some(([p]) => p === o)); if (wrong.length) fail('a page called ' + wrong.join(', '));
    for (const [page, openPage] of PAGES.filter(([p]) => !only.length || only.includes(p))) {
      await openPage(); await sleep(2500); if (page === (only[0] ?? 'album')) pic('phone');
      for (const [what, d, f, size] of SCREENS) {
        if (what !== '412 dp') { sh(`settings put system font_scale ${f}`); if (size) sh(`wm size ${size}`); sh(`wm density ${d}`); await sleep(5000); }
        const slug = `${page}-${what.replace(/\W+/g, '-')}`; pic(slug);
        // (looked at again until the page can be read: right after a new size and text the emulator sometimes had nothing to say, and every check of that screen fell, 24 Dec)
        const u = await waitUi((n) => n.some((x) => /^Back$/.test(label(x)) && x.w > 20), 20000, 800) || dump() || [], w = Math.max(...u.map((x) => x.x2)), h = Math.max(...u.map((x) => x.y2)), px = d / 160, dp = (v) => Math.round(v / px);
        // the name and the first song, in numbers: the same walk on the code before says whether the songs moved down
        const sideways = what.endsWith('on its side'), named = u.filter((x) => label(x).startsWith(title.split(',')[0])).sort((a, b) => a.y1 - b.y1);
        // (on its side a narrow playlist column has the name under the cover: there it only has to be whole on the first screen)
        const name = named.find((x) => sideways ? x.y2 <= h : x.y1 < h * .6), first = u.filter((x) => /^More options for /.test(label(x))).sort((a, b) => a.y1 - b.y1)[0];
        console.log(`MEASURE ${slug}: screen ${dp(w)}x${dp(h)} dp; name ${name ? `${dp(name.x1)},${dp(name.y1)} ${dp(name.w)}x${dp(name.h)}` : 'not found'}; first song ${first ? dp(first.y1) : 'not on the screen'}`);
        check(`${page}, ${what}: the name is on the screen, inside it`, !!name && name.x1 >= 0 && name.x2 <= w, name ? `${dp(name.x1)}-${dp(name.x2)} of ${dp(w)}` : `${title}: ${named.length ? named.map((x) => `${dp(x.y1)}-${dp(x.y2)}`).join(', ') + ` of ${dp(h)} high` : 'nowhere on the page'}`);
        const at = (re) => u.find((x) => re.test(label(x)) && x.w > 20), more = at(/^More$/), play = u.find((x) => /^Play$/.test(label(x)) && x.w > 44 * px && x.cy < h * .6), small = [at(/^Shuffle$/), at(/^Share$/), more].filter(Boolean);
        // on its side the header is a column beside the songs with buttons of its own: there Play is whole on the first screen (under a cover of nearly the full height it was below it, 23 Dec)
        if (what.endsWith('on its side')) { const p = u.find((x) => /^Play$/.test(label(x)) && x.h > 40 * px); check(`${page}, ${what}: Play is whole on the first screen`, !!p && p.y2 <= h, p ? `to ${p.y2} of ${h}, ${dp(p.w)}x${dp(p.h)} dp` : 'no Play on the screen');
          // ...and so is Shuffle: the page's own buttons went half under the playing bar on a phone on its side (24 Dec)
          const s = small.find((x) => /^Shuffle$/.test(label(x))); check(`${page}, ${what}: Shuffle is whole above the playing bar`, !!s && dp(s.h) >= 40, s ? `${dp(s.w)}x${dp(s.h)} dp at ${dp(s.y1)} of ${dp(h)}` : 'no Shuffle on the screen');
          check(`${page}, ${what}: Share and More are there too, whole`, ['Share', 'More'].every((b) => small.some((x) => label(x) === b && dp(x.h) >= 40)), u.map(label).filter(Boolean).slice(0, 30).join(' | ').slice(0, 300)); }
        else {
          const says = `${play ? `Play ${dp(play.w)}x${dp(play.h)} dp at ${dp(play.x1)},${dp(play.y1)}` : 'no Play'}, small ${small.map((x) => `${dp(x.w)} at ${dp(x.x1)},${dp(x.y1)}`).join('; ')}`;
          // 4x6: the cover lies behind the top; Play is round at the right end of the icons' row, under the name, clear of the icons and of the first song
          // (an artist's page keeps its round picture with Play on its corner, left of the name: 4e9)
          const round = !!play && Math.abs(play.w - play.h) <= 2 && dp(play.w) >= 48 && !!name && (!first || play.y2 <= first.y1);
          if (page === 'artist') check(`${page}, ${what}: a round Play on the picture's corner, left of the name, clear of the icons and the songs`, round && play.x2 <= name.x1 + 1 && small.every((x) => x.x1 >= play.x2 - 1), says);
          else check(`${page}, ${what}: a round Play at the right under the name, clear of the icons and the songs`, round && play.y1 >= name.y2 - 2 && play.x2 <= w && small.every((x) => x.x2 <= play.x1), says);
          check(`${page}, ${what}: three icons in one row under the name, whole`, small.length >= 2 && small.every((x) => dp(x.w) >= 47 && x.x2 <= w && Math.abs(x.cy - small[0].cy) < 4) && small[0].y1 >= (name?.y2 ?? 0) - 2, says);
          // a tap on it plays, the next pauses
          if (what === '412 dp' && play) { const x = Math.round(play.cx), y = Math.round(play.cy), now = (w0) => waitUi((n) => n.some((q) => label(q) === w0 && Math.abs(q.cx - play.cx) < 20 * px && Math.abs(q.cy - play.cy) < 20 * px), 12000, 700);
            sh(`input tap ${x} ${y}`); check(`${page}: a tap on Play plays, and it says Pause`, await now('Pause')); pic(`${page}-on`); sh(`input tap ${x} ${y}`); check(`${page}: the next one pauses`, await now('Play')); }
          const back = at(/^Back$/); check(`${page}, ${what}: nothing stands on Back`, !!back && [name, play, ...small].filter(Boolean).every((x) => x.x1 >= back.x2 || x.y1 >= back.y2), back ? `Back to ${dp(back.x2)},${dp(back.y2)}` : 'no Back');
        }
        if (what !== '412 dp') await reset();
      }
      for (let i = 0; i < 4 && !(dump() || []).some((x) => /^(Library|Explore)$/.test(label(x)) && x.cy > 1800); i++) { key('KEYCODE_BACK'); await sleep(1200); }
    }
    console.log(ok ? 'long-play: all passed' : 'long-play: FAILED'); process.exit(ok ? 0 : 1);
  },
  // the picture at the top opened; Devices at its foot
  menu: async () => { for (let i = 0; i < 4 && !(dump() || []).some((x) => label(x) === 'Private session' || /^Private session/.test(x.desc || '')); i++) await tap(/^Account/, 0, 500); }, 'devices-page': async () => { await tap(/^Devices$/, 2500); }, devices: async () => { await tap(/^Devices$/, 1800); for (let i = 0; i < 4; i++) sh('input swipe 540 1600 540 700 300'); },
  search: () => tap(/^Search$/, 1800), settings: () => tap(/^Settings$/, 1800),
  audiotest: async () => { await go.settings(); for (let i = 0; i < 12 && !(dump() || []).some((x) => /^Audio test/.test(label(x))); i++) sh('input swipe 540 1500 540 1100 400'); await tap(/^Audio test/); },
  // (at 320 dp the made-up library's few named songs fill the first screen: down to a numbered one)
  playing: async () => { await go.songs(); await tap(/^Song \d+$/, 500, 1850, true); await waitUi((x) => x.some((y) => /Open Now Playing/.test(label(y))), 12000, 700); /* (by its name: at another size the bar stands at another height, and it was looked for between 1930 and 2130, 24 Dec) */
    // (tapped while the bar still slid in, nothing opened and the walk went on over the list of songs: the bar still there means it did not open, 24 Dec)
    // (an empty reading is no answer: moving pictures give those. Only the page's own Close, or its colours in the app's log, says it is open)
    let open = false, held = false; for (let i = 0; i < 14 && !open; i++) { const u = dump() || [], bar = u.find((x) => /Open Now Playing/.test(label(x)));
      open = u.some((x) => /^Close Now Playing/.test(label(x))) || (!bar && /^now-playing (cover|last|default)/m.test(sh('logcat -d -v raw -s FLACieColour:I', { quiet: true })));
      if (!open) { if (bar) tapAt(bar.x1 + Math.round(bar.w * .2), bar.cy); /* on its cover: the DJ's button stands in the middle of the bar */ else if (!u.length && i === 4) { key('KEYCODE_MEDIA_PAUSE'); held = true; } await sleep(2000); } }
    if (held) key('KEYCODE_MEDIA_PLAY');
    if (!open) fail('Now Playing, opened from its bar');
    await tipGone(); },
  // a short message (3s5), pictured while it is on: the chip after "Add to queue", the bar after a long press on its play button ("Volume at max")
  'says-chip': async () => { await go.playing(); await tap(/^More options$/); await saying(/^Add to queue$/, (n) => tapNode(n)); },
  'says-bar': async () => { await go.songs(); await tap(/^Song \d+$/, 500, 1850); await saying(/^(Pause|Play)$/, hold); },
  // the messages that come when something is finished (3s5): a song saved offline, the music sent to another device. Android is asked for more reading time
  // (Settings > Accessibility), which FLACie follows: 2.5 s is less than one look at the screen here
  'says-done': async () => {
    const time = (ms) => sh(`settings put secure accessibility_non_interactive_ui_timeout_ms ${ms}`, { quiet: true });
    const read = async (re, name) => { const n = await waitUi((x) => x.some((y) => re.test(label(y))), 30000, 300); shot(path.join(arg('shots', '.'), `${name}.png`)); console.log(`${n ? 'PASS' : 'FAIL'} ${name}: ${n ? label(n.find((y) => re.test(label(y)))) : 'not said'}`); return !!n; };
    const press = async (re) => { const n = await waitUi((x) => x.some((y) => re.test(label(y))), 30000, 700); if (!n) fail(String(re)); tapNode(n.find((y) => re.test(label(y)))); };
    process.on('exit', () => time(0)); time(20000); let ok = true;
    {
      await fetch(`${MOCK}/__session?play=idle`); await go.songs(); await tap(/^Song \d+$/, 500, 1850);
      await press(/^Pause$/); await sleep(1500);   // (the screen often can't be read while music plays)
      const more = (dump() || []).find((x) => /^More/.test(x.desc || '') && x.cy > 1100 && x.cy < 1850); if (!more) fail('a song\'s More'); tapNode(more); await sleep(1500);
      await tap(/^Save offline/, 0, 2300, true); await press(/^Save 1 song$/); ok = await read(/^Saved .+ offline$/, 'saved') && ok;
      await press(/^Play$/); await sleep(1500);
      await tap(/^Devices$/, 1800); await press(/^Send to /); ok = await read(/^Playing on Chrome$/, 'device') && ok;
      const sent = (await (await fetch(`${MOCK}/__session`)).json()).sent, still = mediaSession().state === 3; if (!sent.includes('PlayNow') || still) ok = false;
      console.log(`the other device got: ${sent.join() || 'nothing'}; the phone ${still ? 'plays on' : 'stopped'}`);
    }
    if (!ok) { shot(path.join(arg('shots', '.'), 'phone.png')); process.exit(1); }
  },
  // another device plays (3k1): it shows above the bar, "Play here" goes on from its second and stops it; "Carry on" from Where you were, while it still plays, too, and pauses it
  'hand-over': async () => {
    let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const until = async (f, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(300)) if (await f()) return true; return false; };
    const other = async (q = '') => (await fetch(`${MOCK}/__session${q}`)).json(), pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`));
    // where the phone is now, in seconds: the session's last word plus the time since, by the phone's own clock
    const here = () => { const t = sh('dumpsys media_session; cat /proc/uptime', { quiet: true }), k = /package=app\.flacie[\s\S]{0,2500}/.exec(t)?.[0] ?? '', a = /state=(?:\w+\()?(\d+)[\s\S]{0,40}?position=(\d+)[\s\S]{0,200}?updated=(\d+)/.exec(k), up = Number(/([\d.]+) [\d.]+\s*$/.exec(t)?.[1]);
      return a && a[1] === '3' ? Number(a[2]) / 1000 + up - Number(a[3]) / 1000 : NaN; };
    const press = async (re) => { const n = await waitUi((x) => x.some((y) => re.test(label(y))), 30000, 500); if (!n) { pic('phone'); const m = mediaSession(); console.log(`FAIL ${re} is not on the screen  (the phone ${m.state === 3 ? 'plays' : 'is silent'}: ${m.description}; the other: ${JSON.stringify(await other()).slice(0, 160)}; seen: ${(dump() || []).map(label).filter(Boolean).join(' | ').slice(0, 500)})`); fail(String(re)); } tapNode(n.filter((y) => re.test(label(y))).pop()); };
    const inLine = async (from) => { let off = NaN; const t0 = Date.now(); await until(() => !Number.isNaN(here())); await sleep(2500); off = here() - (from.at + (Date.now() - from.when) / 1000); return { off, took: Date.now() - t0 }; };
    // 1. it shows above the bar, and Play here
    await other('?play=song&at=60'); const strip = await waitUi((x) => x.some((y) => /^Listening on Chrome$/.test(label(y))), 60000, 800); check('the other device shows above the bar', !!strip); pic('phone'); pic('strip');
    await tap(/^Devices$/, 1800); const s1 = { ...(await other()), when: Date.now() }; await press(/^Play here$/); const a = await inLine(s1);
    check('Play here goes on from its second', Math.abs(a.off) < 2, `${a.off.toFixed(2)} s from where it was`); check('and stops it', (await other()).sent.includes('Stop'), (await other()).sent.join());
    // 2. Carry on from its moment while it plays: from now, not from the saved second (20 s back), and paused there
    sh('input keyevent 127'); await sleep(1500); await other('?play=song&at=50'); await sleep(12000);
    for (let i = 0; i < 6 && !(dump() || []).some((x) => /^Carry on from /.test(label(x)) && x.cy < 1650); i++) sh('input swipe 540 1600 540 900 400'); pic('where');
    const s2 = { ...(await other()), when: Date.now() }; await press(/^Carry on from /); const b = await inLine(s2);
    check('Carry on goes on from where it is now', Math.abs(b.off) < 2, `${b.off.toFixed(2)} s`); check('and it is paused there', await until(async () => (await other()).paused, 8000), (await other()).sent.join());
    // 3. the strip's own button, a device out of reach, and a server that says nothing (24 Dec): the phone is silent again, so the strip is back
    const sees = (re, ms = 20000) => waitUi((x) => x.some((y) => re.test(label(y))), ms, 500);
    sh('input keyevent 127'); await sleep(1500); await other('?play=song&at=20'); await press(/^Pause Chrome$/);
    check('Pause on the strip turns into Play', !!await sees(/^Play on Chrome$/, 8000)); await sleep(5000); check('and stays so', !!await sees(/^Play on Chrome$/, 4000));
    // Home with the strip scrolls as well as without it: the middle frame of the same swipes, in the same run
    // (in turns, twice each and the better one counted: whichever came first was the slower one on GitHub's emulator, 450 against 300 ms)
    // (a finger that always moves: a swipe reached the busy app as a tap, opened a mix and played it, 25 Dec)
    const frames = async () => { sh('dumpsys gfxinfo app.flacie reset', { quiet: true }); for (let i = 0; i < 3; i++) { drag(540, 1500, 540, 700, 12); drag(540, 700, 540, 1500, 12); } return Number(/50th percentile: (\d+)ms/.exec(sh('dumpsys gfxinfo app.flacie', { quiet: true }))?.[1]); };
    const strips = (yes) => waitUi((x) => x.length > 5 && x.some((y) => /^Listening on/.test(label(y))) === yes, 20000, 500); await tap(/^Home$/, 1800); const withIt = [], without = [];
    for (let i = 0; i < 2; i++) { await other('?play=song&at=20'); await strips(true); withIt.push(await frames()); await other('?play=none'); await strips(false); without.push(await frames()); }
    check('Home scrolls as fast with the strip', Math.min(...withIt) > 0 && Math.min(...withIt) <= Math.min(...without) * 1.3 + 4, `${withIt.join(' and ')} ms a frame with it, ${without.join(' and ')} without`);
    check('and scrolling it started nothing', mediaSession().state !== 3, String(mediaSession().description));
    await other('?play=song&at=20&deaf=1'); await press(/^Pause Chrome$/); check('a device out of reach is said', !!await sees(/^Couldn't reach Chrome$/, 8000)); pic('out-of-reach');
    check('and the button is Pause again', !!await sees(/^Pause Chrome$/, 8000));
    await other('?play=song&at=20&silent=1'); check('without a word from the server the strip goes', await until(async () => { const u = dump(); return u?.length && !u.some((y) => /^Listening on/.test(label(y))); }, 55000)); pic('no-word');
    await other('?play=song&at=20'); check('and is back when it answers', !!await sees(/^Listening on Chrome$/, 20000));
    if (!ok) console.log(sh('logcat -d -s FLACieConnect:D', { quiet: true }).split('\n').slice(-25).join('\n')); console.log(ok ? 'hand-over: all passed' : 'hand-over: FAILED'); process.exit(ok ? 0 : 1);
  },
  // one song, one cover (3g4): the row picture is saved, the song gets another copy's, Now Playing is opened for the first time; the bar and the lists must follow
  'one-cover': async () => {
    const pic = (n) => shot(path.join(arg('shots', '.'), `${n}.png`)); await go.songs(); await sleep(4000); pic('phone'); pic('before');
    await fetch(`${MOCK}/__cover?v=2`); await tap(/^Song \d+$/, 500, 1850); await sleep(4000); await tap(/^Song \d+$/, 1930, 2130); await sleep(6000); pic('now-playing');
    await tap(/^More options$/); await sleep(1500); pic('menu'); key('KEYCODE_BACK'); await sleep(1500);
    await tap(/^Lyrics$/); await sleep(5000); pic('lyrics');   // (its small cover is the place the report was about)
    for (let i = 0; i < 3 && !await waitUi((x) => x.some((y) => /^Devices$/.test(label(y))), 6000, 700); i++) { key('KEYCODE_BACK'); await sleep(1500); } await sleep(1000); pic('bar'); console.log('one-cover: pictures taken'); process.exit(0);
  },
  // "Make a version" (3r1): the song playing turns into Slowed at a tap, Keep has it made, and closing the sheet gives the song back
  'make-version': async () => {
    const speed = () => Number(/PlaybackState \{state=[\s\S]{0,120}? speed=([\d.]+)/.exec(/package=app\.flacie[\s\S]{0,2500}/.exec(sh('dumpsys media_session', { quiet: true }))?.[0] ?? '')?.[1] ?? NaN);
    const until = async (f, ms = 15000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(400)) if (await f()) return true; return false; };
    let ok = true; const check = (name, yes, info = '') => { ok = ok && !!yes; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
    const read = (re, ms = 25000) => waitUi((x) => x.some((y) => re.test(label(y))), ms, 500), press = async (re) => { const n = await read(re); if (!n) { shot(path.join(arg('shots', '.'), 'phone.png')); console.log((dump() || []).map(label).filter(Boolean).join(' | ')); fail(String(re)); } tapNode(n.find((y) => re.test(label(y)))); };
    await go.songs(); await tap(/^Song \d+$/, 500, 1850); check('the song plays as it is', await until(() => speed() === 1), String(speed()));
    await press(/^Pause$/); await sleep(1500);
    // the menu of the song that plays: Now Playing's own
    await tap(/^Song \d+$/, 1930, 2130); await tap(/^More options$/); await tap(/^More for this song/); await tap(/^Make a version/, 0, 2300, true);
    shot(path.join(arg('shots', '.'), 'phone.png')); shot(path.join(arg('shots', '.'), 'opened.png'));
    await press(/^Slowed \+ reverb$/); check('a tap plays it slower, at once', await until(() => speed() === 0.85), String(speed()));
    check('and Keep says what it keeps', !!await read(/^Keep slowed \+ reverb$/)); shot(path.join(arg('shots', '.'), 'phone.png'));
    await press(/^Sped up$/); check('another one takes its place', await until(() => speed() === 1.25), String(speed()));
    await press(/^Sped up$/); check('a second tap gives the song back', await until(() => speed() === 1), String(speed()));
    check('nothing is made before Keep', (await (await fetch(`${MOCK}/__remix`)).json()).asked.length === 0);
    // each of the four is kept once; when one isn't, what the sheet says and a picture of it
    const styles = [['bass', 'Bass boosted'], ['sped', 'Sped up'], ['slowed', 'Slowed + reverb'], ['deeper', 'Slowed (deeper)']], asked = async (again = 3) => { try { return (await (await fetch(`${MOCK}/__remix`)).json()).asked; } catch (e) { if (!again) throw e; await sleep(400); return asked(again - 1); } }, exactly = (t) => new RegExp(`^${t.replace(/[()+]/g, '\\$&')}$`);
    for (const [i, [id, name]] of styles.entries()) {
      await press(exactly(name)); await press(exactly(`Keep ${name.toLowerCase()}`)); const there = async () => (await asked()).length === i + 1;
      // (a busy emulator loses a tap now and then: said, and pressed once more)
      if (!await until(there, 8000)) { console.log(`note: Keep pressed twice for ${id}`); await press(exactly(`Keep ${name.toLowerCase()}`)); }
      // (reading the screen can take half a minute while music plays and the wheel turns)
      const came = await until(there, 8000), said = !!await read(/^In your library$/, 90000), a = (await asked()).at(-1);
      const good = came && said && a?.style === id && a.preview === false && !!a.item; check(`${name}: made once, for the whole song, and says so`, good, good ? '' : `asked ${JSON.stringify(await asked())}, on screen: ${(dump() || []).map(label).filter(Boolean).slice(-12).join(' | ')}`);
      if (!good) { shot(path.join(arg('shots', '.'), `keep-${id}.png`)); break; }
    }
    await press(/^Sped up$/); await until(() => speed() === 1.25); await press(/^Close$/); check('closing it gives the song back', await until(() => speed() === 1), String(speed()));
    for (const [d, w] of [[480, 360], [540, 320]]) { sh(`wm density ${d}`); await sleep(3000); await tap(/^More options$/); await tap(/^More for this song/); await tap(/^Make a version/, 0, 2300, true); shot(path.join(arg('shots', '.'), `mv-${w}.png`)); check(`${w} dp: the four and Keep are on the screen`, (await read(/^Pick a version$/))?.filter((x) => /^(Slowed|Sped|Bass|Pick a)/.test(label(x)) && x.cy < 2215).length >= 5); await press(/^Close$/); await sleep(1200); }
    sh('wm density reset'); console.log(ok ? 'make-version: all passed' : 'make-version: FAILED'); process.exit(ok ? 0 : 1);
  },
};
if (!go[PAGE]) fail(`page ${PAGE}`);
await tidy(); await go[PAGE](); await sleep(2000); await atWidth();
for (let i = 0; i < 10 && prompt(); i++) await sleep(1200);
if (prompt()) fail(`a page without prompts: "${prompt()}" is still on it`);
await inCoverColours();
shot(path.join(arg('shots', '.'), 'phone.png'));
// more pages from the same start (a start and sign-in are four minutes, a page is ten seconds, 30 Dec)
for (const p of (process.env.SQUAD_PHONE_ALSO || '').split(',').filter((x) => go[x])) {
  await go[p](); await sleep(2500); for (let i = 0; i < 10 && prompt(); i++) await sleep(1200);
  await inCoverColours(); shot(path.join(arg('shots', '.'), `also-${p}.png`));
}
console.log('done'); process.exit(0);
