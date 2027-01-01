// Long lists on the phone start short and open by a press (1f5): Search's songs, Radio's stations, and the songs of a station's own page. Show more, then more,
// then all of them; a press on a row plays the whole list, not only the rows shown. At the phone's own size, then the first press again on the smallest
// phone (usual and the biggest text) and on a tablet. The FLACie Web it runs has a mix made beforehand (radio-stations.json) and forty pretend stations.
//   node squad/test/check.mjs --walk "show-more-android.mjs --sizes phone,tablet" "show-more-android.mjs --sizes smallest,smallest-big-text"
// (in two parts: all four sizes ran past the half hour a walk has, 25 Dec)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, label, tapNode, tapAt, typeText, key, waitUi, dump, shot, drag, mediaSession } from './adbui.mjs';
import { signIn, welcomeAway } from './signin-ui.mjs';
import { fitsEverywhere } from './sizes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/show-more'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); };
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[show-more]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. the station directory: forty stations, more than a list shows at first (fourteen; with nine there was rightly no button, 25 Dec)
  const STN = Number(arg('station', 5397 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
  const list = Array.from({ length: 40 }, (_, i) => ({ stationuuid: 'lab-' + i, name: `Lab Wave ${i + 1}`, url_resolved: `http://127.0.0.1:${STN}/live`, favicon: '', tags: 'dance', country: 'The United States Of America', countrycode: 'US',
    language: 'english', codec: 'MP3', bitrate: 128, votes: 900 - i, lastcheckok: 1 }));
  const dir = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(list.filter((x) => x.name.toLowerCase().includes((new URL(req.url, 'http://x').searchParams.get('name') ?? '').toLowerCase())))); }).listen(STN, '127.0.0.1');
  kids.push({ kill: () => dir.close() });
  const lib = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=20`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const mix = [{ Id: 'test-one', Name: 'Test Mix One', Lists: 1, Songs: lib.map((x) => ({ Title: x.Name, Artist: (x.Artists ?? [x.AlbumArtist])[0], DurationMs: 0 })) }];

  // 3. FLACie Web, its own data folder
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'radio-stations.json'), JSON.stringify({ testmix: { At: new Date().toISOString(), List: mix } }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${STN}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web)
  requireEmulator(); reset();
  process.on('exit', reset);   // (the screen and the text size are put back whatever happens)
  await signIn(`http://10.0.2.2:${PORT}`);

  let W = 1080, H = 2400, DP = 2.625;
  const measure = () => { const z = sh('wm size', { quiet: true }), d = sh('wm density', { quiet: true });
    const m = /Override size: (\d+)x(\d+)/.exec(z) || /Physical size: (\d+)x(\d+)/.exec(z), dd = /Override density: (\d+)/.exec(d) || /Physical density: (\d+)/.exec(d);
    W = Number(m[1]); H = Number(m[2]); DP = Number(dd[1]) / 160; };
  const step = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  const results = []; const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); if (!ok) step(`failed-${results.length}`); return !!ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const all = (re) => (dump() ?? []).filter((x) => re.test(label(x)));
  // a tab: the lowest thing with exactly its name (a tablet may have them in a rail at the side)
  const tapNav = async (name) => { const n = (await waitUi((x) => x.some((y) => label(y) === name), 20000, 800) ?? []).filter((x) => label(x) === name).sort((a, b) => b.cy - a.cy || a.cx - b.cx)[0]; if (n) tapNode(n); await sleep(2000); return !!n; };
  // (a finger that moves on its way: `input swipe` arrives as a tap on a slow emulator)
  // (from .6 of the height: at .68 the finger came down on the player's bar of the smallest phone, and no page scrolled, 25 Dec)
  const down = () => drag(W / 2, H * .6, W / 2, H * .3), up = () => drag(W / 2, H * .35, W / 2, H * .8);
  // clear of the top bar, and of the player's bar and the tabs under the list
  const inSight = (x) => x.cy > H * .1 && x.cy < H - 150 * DP;
  const whole = (b) => b.x1 >= 0 && b.x2 <= W && b.w > 0 && b.h > 0;
  // the button under a list, scrolled to; what it says, or null when the list has none
  const MORE = /^(Show more|Show even more|Show all \d+|Show fewer songs)$/;
  const reach = async (find1, tries = 30) => { for (let i = 0; i < tries; i++) { const b = find1(dump() ?? []); if (b) return b; down(); await sleep(900); } return null; };
  const more = (tries) => reach((u) => u.find((x) => MORE.test(label(x)) && inSight(x)), tries);
  // Back puts the keyboard away, but with none up it leaves the page
  const keyboardAway = async () => { if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }) ?? '')) key('KEYCODE_BACK'); await sleep(1500); };
  // letters sent before the field is open go nowhere: a slow emulator took longer than the second and a half it had (25 Dec)
  const fieldOpen = async () => { await waitUi((n) => n.some((x) => /EditText/.test(x.cls)), 12000, 700); await sleep(900); };
  const pause = async () => { if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(1200); } };

  // 1. Search: more than four songs called this
  async function search(size) {
    // Search itself, by its own field: with big text the press on the tab once left Home there, and the words went into Home's box (25 Dec)
    const isBox = (x) => /^Songs, albums/.test(label(x));
    let open = false; for (let i = 0; i < 3 && !open; i++) { await tapNav('Search'); open = !!await waitUi((n) => n.some(isBox), 10000, 800); }
    if (!check(`${size}, Search opens`, open)) return;
    // the words read back and typed again: after a new screen size the first press opened no keyboard and nothing was typed (25 Dec)
    const written = () => (dump() ?? []).some((x) => /EditText/.test(x.cls) && x.text === 'song 1');
    for (let i = 0; i < 3 && !written(); i++) {
      const c = (dump() ?? []).find((x) => label(x) === 'Clear search'); if (c) { tapNode(c); await sleep(800); }
      const box = (dump() ?? []).find(isBox); if (box) tapAt(W * .45, box.cy);   /* (the middle of the field: its grey words run past in big text, and the middle of what shows of them was the magnifier, 1 Jan) */ await fieldOpen(); log(`field ${size} try ${i}:`, box ? `${box.x1},${box.y1} ${box.w}x${box.h}` : 'no box', sh('dumpsys input_method', { quiet: true }).split('\n').filter((l) => /mInputShown|mServedView|mCurFocusedWindow=/.test(l)).map((l) => l.trim().slice(0, 140)).join(' ; ')); shot(path.join(SHOTS, `${size}-field-${i}.png`)); typeText('song 1'); for (let j = 0; j < 8 && !written(); j++) await sleep(800);
    }
    if (!check(`${size}, the words stand in Search's field`, written(), (dump() ?? []).filter((x) => /EditText/.test(x.cls)).map((x) => `"${x.text}"`).join(', ') || 'no field: ' + texts().slice(0, 20).join(' | '))) return;
    await keyboardAway(); await sleep(1500); step(`${size}-1-search`);
    // (beside a Top result the few songs end in See all songs, which opens them all; else in Show more)
    const first = await reach((u) => u.find((x) => /^(Show more|See all songs)$/.test(label(x)) && inSight(x)), 16);
    if (!check(`${size}, Search: the songs end in a button that opens the rest`, first && whole(first), first ? label(first) : 'no button')) return;
    const seen = new Set(), look = () => { for (const x of texts()) { const m = /^Song \d+$/.exec(x); if (m) seen.add(m[0]); } };
    look(); const before = seen.size;
    tapNode(first); await sleep(2500);
    for (let i = 0; i < 10 && seen.size < 8; i++) { look(); down(); await sleep(900); }
    step(`${size}-1-search-more`); check(`${size}, Search: a press shows more of them`, seen.size >= 8 && seen.size > before, `${before} songs, then ${seen.size}`);
  }

  // 2. Radio's stations
  async function radio(size) {
    check(`${size}, Home opens`, await tapNav('Home'));
    // (Home's Radio tab, then the way to the page beside the station's name; no strip any more, 4m1)
    for (const re of [/^Radio$/, /^The Radio page$/]) { const x = await reach((u) => u.find((n) => re.test(label(n)) && inSight(n)), 12); if (x) tapNode(x); await sleep(3000); } step(`${size}-2-radio`);
    // (720x1280 with the largest letters: 40 drags got to station 9 of 20, the page moving all the while. It goes on as long as it moves, and says how far it came, 1 Jan)
    let b = null, was1 = ''; const way = [];
    for (let i = 0; i < 5 && !b; i++) { b = await reach((u) => u.some((x) => /Lab Wave \d/.test(label(x))) ? u.find((x) => MORE.test(label(x)) && inSight(x)) : null, 25); if (b) break;
      const at = (dump() ?? []).filter((x) => /^Play Lab Wave/.test(label(x))).map((x) => `${label(x)}@${x.cy}`).join(','); way.push(at.split(',')[0]); if (at && at === was1) break; was1 = at; }
    if (way.length) log(`${size}, Radio, every 25 drags:`, way.join(' | '));
    if (!check(`${size}, Radio: the stations end in a button`, b && whole(b), b ? label(b) : 'no button')) return;
    const was = label(b); tapNode(b); await sleep(1800);
    const next = all(MORE).map(label); step(`${size}-2-radio-more`); check(`${size}, Radio: a press shows more`, !next.includes(was), `${was} -> ${next.join(',') || 'all shown'}`);
  }

  // 3. a station's own page: three songs, then Show more
  async function station(size, full) {
    // the field is at the page's top: all of it under the page's bar (its first edge was enough, the press went beside it, and the letters moved the focus to Back).
    // Then the word is read back, and typed again when it is not there (25 Dec)
    const field = () => all(/^Find a station or make a mix$/).filter((x) => inSight(x) && x.y1 > (all(/^Back$/)[0]?.y2 ?? 0)).pop(), typed = () => (dump() ?? []).some((x) => /testmix/.test(x.text ?? ''));
    for (let i = 0; i < 120 && !field(); i++) { up(); await sleep(700); }
    for (let i = 0; i < 3 && !typed(); i++) { const f = field(); if (f) tapAt(f.cx, f.cy); await fieldOpen(); typeText('testmix'); for (let j = 0; j < 8 && !typed(); j++) await sleep(800); }
    if (!check(`${size}, the word stands in Radio's search field`, typed(), typed() ? '' : texts().slice(0, 20).join(' | '))) return;
    await keyboardAway();
    const r = await reach((u) => u.find((x) => /^testmix Radio$/.test(label(x)) && inSight(x)), 10); if (r) tapNode(r);
    const head = await waitUi((n) => has(n, 'Test Mix One'), 40000, 1200); step(`${size}-3-station`);
    if (!check(`${size}, the station's page opens`, head)) return;
    const songs = new Map(); let last = null;   // the rows seen on the way down to the button, and the lowest of them; the player's bar also names a song once one plays (25 Dec: counted as a fourth)
    const seen = async () => { songs.clear(); for (let i = 0; i < 16; i++) { const u = dump() ?? [], bar = u.filter((x) => /Open Now Playing/.test(label(x)));
      for (const x of u) { const m = /^Song \d+/.exec(label(x)); if (m && inSight(x) && !bar.some((p) => x.cy >= p.y1 && x.cy <= p.y2)) { songs.set(m[0], `${label(x).slice(0, 40)} at ${Math.round(x.cy / H * 100)}%`); last = x; } }
      const b = u.find((x) => MORE.test(label(x)) && inSight(x)); if (b) return b; const at = JSON.stringify(u.map(label)); down(); await sleep(900); if (JSON.stringify((dump() ?? []).map(label)) === at) break; } return null; };
    let b = await seen();
    if (!check(`${size}, the station: three songs, then Show more`, songs.size === 3 && b && label(b) === 'Show more' && whole(b), `${songs.size} songs, ${b ? label(b) : 'no button'}: ${[...songs.values()].join('; ')}`)) return;
    if (full) {   // the last row shown, pressed: what comes after it is on the list too
      tapNode(last); for (let i = 0; i < 40 && mediaSession().state !== 3; i++) await sleep(500);
      const played = new Set();
      for (let i = 0; i < 6; i++) { const now = mediaSession().description; if (now) played.add(now); key('KEYCODE_MEDIA_NEXT'); await sleep(2000); }
      await pause();
      check(`${size}, the station: a press on a row plays on past the rows shown`, played.size >= 5, [...played].map((x) => x.split(',')[0]).join(' | '));
      b = await more(10); if (!b) { check(`${size}, the station: the button is still there after a song was pressed`, false, texts().slice(0, 20).join(' | ')); return; }
    }
    tapNode(b); await sleep(1800); const c = await more(16); step(`${size}-3-station-more`);
    if (!check(`${size}, the station: a press shows more, then Show even more`, c && label(c) === 'Show even more', c ? label(c) : 'no button') || !full) return;
    tapNode(c); await sleep(1800); const d = await more(20);
    if (!check(`${size}, the station: ...then all of them`, d && label(d) === 'Show all 20', d ? label(d) : 'no button')) return;
    tapNode(d); await sleep(1800); const e = await seen(); step(`${size}-3-station-all`); check(`${size}, the station: ...and no button is left`, !e, e ? label(e) : '');
    // the same page, from its top, on the sizes the loop below does not have (a common phone with big text, the open fold) and past no side
    for (let i = 0; i < 12; i++) { up(); await sleep(300); }
    await fitsEverywhere({ name: 'station', there: /^Song 3\b/, check, shots: SHOTS, at: [0.6, 0.3] });   // (clear of the player's bar, as down())
  }

  /** FLACie closed whole before the screen or the text size changes. */
  const launch = async () => { sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => has(n, 'Library'), 60000, 1500); await sleep(4000); };
  const setScreen = async (size, density, font) => {
    await pause(); sh(`am force-stop ${PKG}`); await sleep(600); reset();
    if (size) { sh(`wm size ${size}`); sh(`wm density ${density}`); }
    sh(`settings put system font_scale ${font}`); await sleep(4000); measure(); await launch();
  };

  measure(); await sleep(12000);   // the library and the account sync (FLACie Web's address)
  await tapNav('Home'); await welcomeAway();
  const sizes = arg('sizes', 'phone,smallest,smallest-big-text,tablet').split(',');
  for (const [size, px, density, font] of [['phone', null, 0, 1], ['smallest', '720x1280', 360, 1], ['smallest-big-text', '720x1280', 360, 2], ['tablet', '1600x2560', 320, 1]].filter((x) => sizes.includes(x[0]))) {
    if (size !== 'phone') await setScreen(px, density, font);
    await search(size);
    await launch(); await radio(size);
    await station(size, size === 'phone');
  }

  const failed = results.filter((x) => !x).length; console.log(`show-more: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); console.log('FAIL the walk ran to its end  (' + (e?.message || e) + ')'); stopAll(); process.exit(1); });
