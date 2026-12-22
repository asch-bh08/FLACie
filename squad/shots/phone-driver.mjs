// run-android.ps1's driver for phone-shot.mjs: signs in to the mock, opens the page named in SQUAD_PHONE_PAGE, saves phone.png in --shots.
// (sign-in and the way to each page are page-shots.mjs's)
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const tools = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'ipodsync', 'tools', 'loadtest');
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi } from '../../ipodsync/tools/loadtest/adbui.mjs';
import { seedProfile } from '../../ipodsync/tools/loadtest/signin-android.mjs';
import { requireMock } from '../../ipodsync/tools/loadtest/require-mock.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8397)), PAGE = process.env.SQUAD_PHONE_PAGE || 'home', PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', ''));
const mock = spawn(process.execPath, [path.join(tools, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', '--colours'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`);
if (PAGE === 'playlist') {
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const tracks = Array.from({ length: 16 }, (_, i) => items[(i * 11) % items.length]).map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: x.Artists?.[0] ?? x.AlbumArtist }));
  await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [], playlists: [{ id: 'shot0', n: 'Late night drive', m: Date.now(), jf: null, tracks }] });
}
if (PAGE === 'version') await seedProfile(MOCK, { v: 2, updated: Date.now(), services: { flacieweb: { url: `http://10.0.2.2:${PORT}` } }, favorites: [], playlists: [] });
requireEmulator(); await requireMock(MOCK);

const fail = (m) => { console.log(`not found: ${m}`); process.exit(1); };
sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`); sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000); if (!ui) fail('the sign-in screen');
if (PAGE === 'signin') { await sleep(2500); shot(path.join(arg('shots', '.'), 'phone.png')); process.exit(0); }
// (a tap while the first screen is still opening can be lost: tapped again)
const box = (n) => n.find((x) => /EditText/.test(x.cls)); let field;
for (let i = 0; i < 4 && !field; i++) {
  const b = find(dump() || [], 'Sign in with Jellyfin'); if (b) tapNode(b);
  field = box((await waitUi((n) => !!box(n), 12000, 1000)) || []);
}
if (!field) fail('the server box');
if (PAGE === 'server') { await sleep(1500); shot(path.join(arg('shots', '.'), 'phone.png')); process.exit(0); }
// (a busy emulator loses letters: read back what is in the box, and typed again when it is not the whole address)
const URL_ = `http://10.0.2.2:${PORT}`; let typed = '';
for (let i = 0; i < 4 && typed !== URL_; i++) {
  tapAt(field.cx, field.cy); await sleep(800); if (typed) { key('KEYCODE_MOVE_END'); for (let k = 0; k < typed.length + 3; k++) key('KEYCODE_DEL'); }
  typeText(URL_); for (let k = 0; k < 6 && typed !== URL_; k++) { await sleep(800); typed = box(dump() || [])?.text ?? ''; }
}
if (typed !== URL_) fail(`the whole address in the server box ("${typed}")`); key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000); if (!ui) fail('the sign-in button');
tapNode(find(ui, 'Sign in with Quick Connect'));
if (!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Signing in'), 60000, 1500)) fail('Home: the sign-in did not go through');
await sleep(6000);

// `scroll`: the thing may be below the screen (the Library's tiles)
const tap = async (re, minY = 0, maxY = 1e9, scroll = false) => {
  for (let i = 0; i < 6; i++) { const n = dump()?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY); if (n) { tapNode(n); await sleep(2500); return; } if (scroll) sh('input swipe 540 1600 540 900 400'); await sleep(1200); }
  console.log('on screen:', (dump() || []).map(label).filter(Boolean).slice(0, 30).join(' | ')); fail(String(re));
};
const library = () => tap(/^(Library|Explore)$/, 1800);
const go = {
  home: async () => { }, library,
  // Home's rows under the picks: down until a shelf's own line is in the upper half
  shelves: async () => { for (let i = 0; i < 12; i++) { const n = dump()?.find((x) => /^(Mixes for you|Radio)$/.test(label(x)) && x.cy < 1100 && x.cy > 150); if (n) return; sh('input swipe 540 1500 540 1000 500'); await sleep(900); } fail('a shelf on Home'); },
  songs: async () => { await library(); await tap(/^Songs$/, 300, 2050, true); }, albums: async () => { await library(); await tap(/^Albums$/, 300, 2050, true); }, artists: async () => { await library(); await tap(/^Artists$/, 300, 2050, true); },
  album: async () => { await go.albums(); await tap(/Album \d+/, 600); }, artist: async () => { await go.artists(); await tap(/Artist \d+/, 600); },
  playlist: async () => { await library(); await tap(/^Late night drive/, 300); },
  // Make a version, on the song playing, turned into one of them, kept, and given back as the sheet closes (each step checked by what the player says)
  version: async () => {
    const heard = (want) => { const s = sh('dumpsys media_session', { quiet: true }); const at = /state=PlaybackState \{state=(?:PLAYING\()?3\)?[^}]*speed=([\d.]+)/.exec(s)?.[1]; console.log(`${Number(at) === want ? 'ok' : 'NOT ok'}: speed ${at}, wanted ${want}`); };
    await go.songs(); await tap(/^Song \d+$/, 500, 1850); await sleep(4000); heard(1);
    const more = dump().find((x) => /^(More|Song menu|More for|Options)/.test(label(x)) && x.cy > 500 && x.cy < 1850); if (!more) fail('a row\'s menu'); tapNode(more); await sleep(2000);
    await tap(/Make a version/, 0, 1e9, true); await tap(/^Slowed deeper/); await sleep(2500); heard(.85);
    await tap(/^Slowed \+ reverb/); await sleep(2500); heard(.85); shot(path.join(arg('shots', '.'), 'phone.png'));
    await tap(/^Sped up/); await sleep(2500); heard(1.25); await tap(/^Bass boosted/); await sleep(2500); heard(1);
    await tap(/^Keep bass boosted/); await sleep(9000); console.log(`${has(dump(), 'In your library') ? 'ok' : 'NOT ok'}: kept`);
    await tap(/^Sped up/); key('KEYCODE_BACK'); await sleep(2500); heard(1); console.log('done'); process.exit(0);
  },
  // a song playing and another album open: the page in its own cover's colour, the bar in the song's
  albumplaying: async () => { await go.songs(); await tap(/^Song \d+$/, 500, 1850); await sleep(2500); await go.albums(); sh('input swipe 540 1500 540 700 400'); await sleep(1200); await tap(/Album \d+/, 600, 1700); },
  liked: async () => { await library(); await tap(/^(Liked songs|Favou?rites)$/, 300, 2050, true); },
  // the picture at the top opened; Devices at its foot
  menu: async () => { for (let i = 0; i < 4 && !(dump() || []).some((x) => label(x) === 'Private session' || /^Private session/.test(x.desc || '')); i++) await tap(/^Account/, 0, 500); }, devices: async () => { await tap(/^Devices$/, 1800); for (let i = 0; i < 4; i++) sh('input swipe 540 1600 540 700 300'); },
  search: () => tap(/^Search$/, 1800), settings: () => tap(/^Settings$/, 1800),
  playing: async () => { await go.songs(); await tap(/^Song \d+$/, 500, 1850); await tap(/^Song \d+$/, 1930, 2130); },
};
if (!go[PAGE]) fail(`page ${PAGE}`);
await go[PAGE](); await sleep(2000);
shot(path.join(arg('shots', '.'), 'phone.png'));
console.log('done'); process.exit(0);
