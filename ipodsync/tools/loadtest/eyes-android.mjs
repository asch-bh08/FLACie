// Every page of the phone app and its menus, opened by a finger and pictured, for a person to look at (3z0, 3f3, 3f7, 4k7, 4i4, 3s5): Home, Search, Library, Songs
// and a song's menu, an album, an artist, a playlist, Liked, Recent, Radio with a station under the needle and a mix's page, Devices, Jam, Import, Downloads,
// Audio test, Settings group by group, the account. Not Now Playing, Lyrics, Info or the DJ: they have walks of their own. It judges only that each page opens,
// plays where it has a Play, and that nothing reaches past a side.
//   node squad/test/check.mjs --walk "eyes-android.mjs"      FLACie Web is .pub-dj (dotnet publish src/FLACie.Server)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { Station, freePort } from './radio-lab.mjs';
import { drag, sh, sleep, setAdb, label, tapNode, tapAt, typeText, key, dump, mediaSession, shot, requireEmulator } from './adbui.mjs';
import { PKG, launch, seedProfile, signIn, dismissGuide, dumpSure } from './signin-android.mjs';
import { sideways } from './sizes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '.'); setAdb(arg('adb', '')); requireEmulator(); fs.mkdirSync(SHOTS, { recursive: true });
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const waitOk = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };

const PORT = await freePort(), WEB = await freePort(), MOCK = `http://127.0.0.1:${PORT}`, DEVICE = `http://10.0.2.2:${PORT}`, data = path.join(here, '.data-eyes');
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--played', '30', '--wavsec', '240'], { stdio: 'ignore', windowsHide: true }));
await waitOk(`${MOCK}/System/Info/Public`); await requireMock(MOCK); await fetch(`${MOCK}/__profile?name=fast`);
const home = /[-_]([A-Z]{2})\b/.exec(String(sh('getprop persist.sys.locale; getprop ro.product.locale', { quiet: true }) ?? ''))?.[1] ?? 'US';
const NAMES = ['Lab Drops FM', 'Lab Drops Gold', 'Harbour Radio', 'Capital Lab 95.8', 'The Very Long Station Name of the North West Coast', 'Night Jazz', 'Rock 101', 'Classic Lab'];
const station = new Station('ffmpeg', home, NAMES); await station.open();
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const lists = ['Morning run', 'Late night drive home after a very long week of work', 'Sunday'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } }, favorites: Array.from({ length: 9 }, (_, i) => song(i * 7)),
  playlists: lists.map((n, k) => ({ id: 'eyes' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 14 }, (_, i) => song(40 + k * 14 + i)) })) });
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
  FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${station.port}` } }));
await waitOk(`http://127.0.0.1:${WEB}/healthz`);

let bad = 0, n = 0, ui = [];
const check = (name, yes, info = '') => { if (!yes) bad++; console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info && !yes ? `  (${info})` : ''}`); return yes; };
const words = (u = ui) => u.map(label).filter(Boolean).slice(0, 40).join(' | ');
/** A picture, numbered in the order taken, its words into walk.txt, and nothing may reach past a side. */
async function pic(name) {
  await sleep(700); shot(path.join(SHOTS, `${String(++n).padStart(2, '0')}-${name}.png`)); ui = dump() ?? [];
  console.log(`PIC ${String(n).padStart(2, '0')}-${name}: ${words().slice(0, 600)}`);
  const past = sideways(ui, 1080); if (past.length) check(`${name}: nothing past a side`, false, past.slice(0, 4).join(' | '));
}
const up = async (times = 1) => { for (let i = 0; i < times; i++) { drag(1040, 700, 1040, 1800); await sleep(500); } };
const down = async () => { drag(1040, 1750, 1040, 700, 8); await sleep(1100); };
/** The first thing on screen matching [re] between minY and maxY, scrolled to; null when there is none. */
async function look(re, { minY = 150, maxY = 1900, most = 14 } = {}) {
  for (let i = 0; i < most; i++) { ui = await dumpSure(); const x = ui.find((v) => re.test(label(v)) && v.cy > minY && v.cy < maxY); if (x) return x; await down(); }
  return null;
}
async function tap(re, o) { const x = await look(re, o); if (!x) return false; tapNode(x); await sleep(2200); return true; }
const tab = async (name) => { for (let i = 0; i < 4; i++) { ui = await dumpSure(); const t = ui.find((x) => label(x) === name && x.cy >= 1900); if (t) { tapNode(t); await sleep(2500); return true; } await sleep(1000); } return false; };
/** The app from its start, on [name]'s tab at its top: every part begins from a known place, whatever the one before left open. */
async function fresh(name = 'Home') {
  sh('input keyevent KEYCODE_MEDIA_PAUSE', { quiet: true }); sh(`am force-stop ${PKG}`); launch(); await sleep(8000);
  if (!await tab(name)) throw new Error(`no ${name} tab; on screen: ${words()}`);
}
/** --only now-playing,playlists: those parts alone. */
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
async function part(name, run) { if (ONLY && !ONLY.includes(name)) return; try { await run(); } catch (e) { check(`${name}: walked through`, false, String(e.message).slice(0, 300)); shot(path.join(SHOTS, `failed-${name.replace(/\W+/g, '-')}.png`)); } }
/** A page: [open] it, picture it, [screens] screens down it. */
async function page(name, opened, screens = 0) {
  if (!check(`${name} opens`, opened, words())) return false;
  await pic(name); for (let i = 1; i <= screens; i++) { await down(); await pic(`${name}-${i + 1}`); }
  return true;
}
const back = async () => { key('KEYCODE_BACK'); await sleep(1400); };
/** A menu opened by the button matching [re]: pictured, pushed up to its end, and closed. */
async function menu(name, re, o = { most: 1, maxY: 2100 }) {
  if (!await page(name, await tap(re, o))) return;
  drag(540, 1900, 540, 900, 8); await sleep(1200); await pic(`${name}-end`); await back();
}
/** The bar pressed on the song's name: its middle is the DJ's button, which opened the DJ instead (27 Dec). */
async function openBar() {
  const bar = await look(/Open Now Playing/, { most: 1, minY: 1500, maxY: 2300 }); if (!bar) return false;
  tapNode({ ...bar, cx: 290 }); await sleep(2200); ui = await dumpSure(); return ui.some((v) => label(v) === 'Close Now Playing');
}
const plays = async () => { for (let i = 0; i < 30; i++) { if (mediaSession().state === 3) return true; await sleep(500); } return false; };

if (!check('signed in', await signIn(DEVICE))) process.exit(1);
await dismissGuide(); await sleep(15000);   // Quick picks and the station lists are worked out as the app starts

await part('home', async () => { await fresh(); await page('home', true, 5); });

await part('search', async () => {
  await fresh('Search'); await page('search', true, 2); await up(4);
  const box = (await dumpSure()).find((x) => /EditText/.test(x.cls)) ?? await look(/^Songs, albums/, { most: 1 });
  if (!check('search: its box', !!box, words())) return;
  tapAt(box.cx, box.cy); await sleep(1500); await pic('search-box-tapped'); typeText('artist 001'); await sleep(2500); await pic('search-typing');
  key('KEYCODE_ENTER'); await sleep(3500); await pic('search-results'); await down(); await pic('search-results-2'); await up(3);
  await menu('search-row-menu', /^More (options )?for /);
});

await part('library', async () => { await fresh('Library'); await page('library', true, 4); });

await part('songs', async () => {
  await fresh('Library');
  if (!await page('songs', await tap(/^Songs$/, { most: 20 }), 1)) return;
  await up(2); await menu('song-menu', /^More (options )?for /);
  const row = await look(/^Song \d+$/, { minY: 600, maxY: 1700, most: 2 });
  if (row) { tapNode(row); check('songs: a tap plays', await plays()); await sleep(1500); await pic('songs-playing-bar'); }
});

// (27 Dec, 4m9: Now Playing was in no picture, so its menu, the quality with the source's mark beside it and the lyrics were never looked at after a change)
await part('now-playing', async () => {
  await fresh('Library'); await tap(/^Songs$/, { most: 20 });
  const row = await look(/^Song \d+$/, { minY: 600, maxY: 1700, most: 2 }); if (!check('now-playing: a song to play', !!row, words())) return;
  tapNode(row); check('now-playing: it plays', await plays());
  // (a song pressed may open Now Playing by itself: then there is no bar to press, 27 Dec)
  if (!await page('now-playing', !!(ui = await dumpSure()).find((v) => label(v) === 'Close Now Playing') || await openBar())) return;
  await menu('now-playing-menu', /^More\b/, { most: 1, minY: 60, maxY: 2350 });
  for (const [t, re] of [['lyrics', /^Lyrics$/], ['info', /^(Song info|Info)$/]]) await page(`now-playing-${t}`, await tap(re, { most: 1, minY: 60, maxY: 2390 }));
});

await part('albums', async () => {
  await fresh('Library');
  if (!await page('albums', await tap(/^Albums$/, { most: 20 }))) return;
  if (!await page('album', await tap(/Album \d+/, { minY: 500, most: 3 }), 1)) return;
  await up(3); await menu('album-menu', /^More$|^More for |^More options/);
  const play = await look(/^(Play|Pause)( .*)?$/, { most: 1 });
  if (check('album: a Play', !!play, words())) { tapNode(play); check('album: Play plays it', await plays()); await sleep(1500); await pic('album-playing'); }
});

await part('artists', async () => {
  await fresh('Library');
  if (!await page('artists', await tap(/^Artists$/, { most: 20 }))) return;
  if (!await page('artist', await tap(/^Artist \d+/, { minY: 500, most: 3 }), 2)) return;
  await up(5); await menu('artist-menu', /^More$|^More for |^More options/);
});

await part('playlist', async () => {
  await fresh('Library');
  if (!await page('playlists', await tap(/^All \d+$/, { most: 8 }))) return;
  if (!await page('playlist', await tap(/^Morning run/, { minY: 300, most: 4 }), 1)) return;
  await up(3); await menu('playlist-menu', /^More$|^More for Morning|^More options/);
});

await part('liked', async () => { await fresh('Library'); await page('liked', await tap(/^Liked songs/, { most: 8 }), 1); });
await part('recent', async () => { await fresh('Library'); await page('recent', await tap(/^Recent($|,)/, { most: 8 }), 1); });
await part('mixes', async () => { await fresh('Library'); await page('mixes-for-you', await tap(/^Mixes($|,)/, { most: 8 }), 1); });

// ---- Radio: the dial's three kinds, a station under the needle, what is under it, and a mix's page ----
await part('radio', async () => {
  await fresh('Library');
  if (!await page('radio', await tap(/^Stations from your music/, { most: 16 }))) return;
  await sleep(4000); await pic('radio-dab-idle');
  const play = await look(new RegExp(`^Play (${NAMES.map((x) => x.replace(/\./g, '\\.')).join('|')})$`), { most: 4 });
  if (check('radio: Play under the needle', !!play, words())) {
    tapNode(play); check('radio: the station plays', await plays(), mediaSession().description ?? '');
    await sleep(8000); await up(3); await pic('radio-station');
    for (let i = 2; i <= 6; i++) { await down(); await pic(`radio-station-${i}`); }
    await up(8); drag(850, 900, 250, 900, 8); await sleep(5000); await pic('radio-dial-turned');
  }
  sh('input keyevent KEYCODE_MEDIA_PAUSE', { quiet: true }); await sleep(2000); await up(8); await pic('radio-stopped');
  for (const [kind, file] of [['Live stations', 'radio-live'], ['Mixes', 'radio-mixes-dial']]) {
    if (!await tap(new RegExp(`^${kind}$`), { most: 2 })) { check(`radio: the ${kind} kind`, false, words()); continue; }
    await sleep(2500); await pic(file);
  }
  const mixPlay = await look(/^Play .+ Radio$/, { most: 2 });
  if (mixPlay) { tapNode(mixPlay); check('radio: a mix plays from the dial', await plays()); await sleep(5000); await pic('radio-mix-on-air'); }
  sh('input keyevent KEYCODE_MEDIA_PAUSE', { quiet: true }); await sleep(2000); await up(8);
  const box = await look(/^Find a station or make a mix$/, { most: 2 });
  if (!check('radio: the find box', !!box, words())) return;
  tapAt(box.cx, box.cy); await sleep(1000); typeText('artist 001'); await sleep(2500); key('KEYCODE_BACK'); await sleep(2000); await pic('radio-find');
  if (!await page('mix-page', await tap(/^artist 001 Radio$/i, { most: 6 }))) return;
  await sleep(4000); await pic('mix-page-ready');
  const p = await look(/^Play$/, { most: 3 });
  if (check('mix page: a Play', !!p, words())) { tapNode(p); check('mix page: Play plays the mix', await plays()); await sleep(4000); await up(4); await pic('mix-page-playing'); }
  await down(); await pic('mix-page-songs'); await menu('mix-song-menu', /^More (options )?for /);
});

await part('devices', async () => { await fresh('Devices'); await page('devices', true, 1); await up(3); await page('jam', await tap(/^Jams?($|,)/, { most: 6 }), 1); });
await part('jams from the library', async () => { await fresh('Library'); await page('jams', await tap(/^Jams($|,)/, { most: 16 })); });
await part('import', async () => { await fresh('Library'); await page('import', await tap(/^Import music/, { most: 10 }), 1); });

await part('settings', async () => {
  await fresh('Settings'); await page('settings', true);
  for (const group of ['Playback', 'DJ', 'Appearance', 'Library', 'Account', 'About']) {
    await fresh('Settings');
    // the row of the list at the top: it takes the page to that group
    await page(`settings-${group.toLowerCase()}`, await tap(new RegExp(`^${group}($|,)`), { most: 1, maxY: 2100 }));
  }
  await fresh('Settings'); for (let i = 1; i <= 14; i++) { await down(); await pic(`settings-scroll-${String(i).padStart(2, '0')}`); }
});
for (const [row, name] of [['Audio test', 'audio-test'], ['Downloads', 'downloads'], ['Server admin', 'server-admin']])
  await part(name, async () => { await fresh('Settings'); await page(name, await tap(new RegExp(`^${row}($|,)`), { most: 3, maxY: 2100 }), 1); });

await part('account', async () => {
  await fresh('Home');
  if (!await page('account-menu', await tap(/^Account/, { most: 1, maxY: 500, minY: 0 }))) return;
  if (await tap(/^(Your account|Account|Profile)$|^Signed in/, { most: 1, minY: 0 })) await page('account', true, 2);
});

console.log(`eyes: ${n} pictures, ${bad} failed`); process.exit(bad ? 1 : 0);
