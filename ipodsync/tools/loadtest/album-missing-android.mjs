// An album the library has only a part of (1o0): opening it asks FLACie Web for the missing songs without a tap, and their rows look like the others: no word, no
// button. The phone reads the album's track list from the public catalogue itself; a stand-in between it and FLACie Web writes down what is asked.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';
import { signIn } from './signin-ui.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, shot } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/album-missing'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[album]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '20', '--wavsec', '345', '--also', 'Daft Punk|Random Access Memories|Get Lucky|8;Daft Punk|Random Access Memories|Contact|13;Daft Punk|Alive 2007|Aerodynamic|2'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. between the phone and FLACie Web: what the phone asks to have fetched
  const REAL = WEB + 40, asked = [];
  const door = http.createServer((req, res) => { const parts = []; req.on('data', (d) => parts.push(d)); req.on('end', () => { const body = Buffer.concat(parts);
    if (req.method === 'POST' && req.url === '/api/download') try { asked.push(JSON.parse(body.toString()).title); } catch { }
    const on = http.request({ host: '127.0.0.1', port: REAL, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }); on.on('error', () => { try { res.destroy(); } catch { } }); on.end(body); }); }).listen(WEB, '0.0.0.0');
  kids.push({ kill: () => door.close() });

  // 3. FLACie Web, its own data folder
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://127.0.0.1:${REAL}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'on', FLACIE_CATALOG_REDIRECT: 'http://127.0.0.1:9', Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  // (the shared sign-in: typed by itself here, the address never arrived on a slow machine and the walk ran on outside the app, 26 Dec)
  requireEmulator(); await signIn(`http://10.0.2.2:${PORT}`); sh('logcat -c', { quiet: true });
  const step = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  const results = []; const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); return ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const tapWord = async (re, below = 0) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > below), 12000, 700) ?? []).filter((y) => re.test(label(y)) && y.cy > below).pop(); if (n) tapNode(n); return !!n; };

  await sleep(12000);   // the library and the account sync (FLACie Web's address)
  for (let i = 0; i < 6; i++) { const u = dump() ?? []; const g = u.filter((x) => /^(Got it|Skip|Done|OK)$/.test(label(x))).pop(); if (!g) break; tapNode(g); await sleep(1200); }
  check('Search opens', await tapWord(/^Search$/, 1900)); await sleep(1500);
  { const sb = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
    const box = (sb ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (sb ?? []).find((x) => /EditText/.test(x.cls)); if (box) tapAt(box.cx, box.cy); }
  // the best result's Play keeps its shape on every size (25 Dec)
  await sleep(800); typeText('contact daft punk'); await sleep(1500); key('KEYCODE_BACK'); await waitUi((n) => n.some((x) => /^Play Contact$/.test(label(x))), 15000, 900);
  await fitsEverywhere({ name: 'top-result', there: /^Play Contact$/, round: /^Play Contact$/, check, shots: SHOTS });
  await tapWord(/^Clear search$/); await sleep(800); { const b = (dump() ?? []).find((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)); if (b) tapAt(b.cx, b.cy); }
  await sleep(800); typeText('random access memories'); await sleep(1500); key('KEYCODE_BACK'); await sleep(4000); step('1-search');
  asked.length = 0;   // (from here on nothing is tapped but the album itself)
  let al = null; for (let i = 0; i < 8 && !al; i++) { al = (dump() ?? []).find((x) => /^Open album Random Access Memories/.test(label(x)) && x.cy > 350 && x.cy < 2050); /* the library's own album says exactly this; suggestions, songs, a stranger's record and the Albums chip only carry its name (25 Dec: a stranger's song was opened) */ if (!al) { sh('input swipe 540 1700 540 900 500'); await sleep(900); } }
  if (al) tapNode(al); const isAlbum = (n) => has(n, 'Give Life Back to Music') && n.some((x) => /^13 songs/.test(label(x))); let page = await waitUi(isAlbum, 180000, 900); if (!page) { const n = dump(); if (isAlbum(n ?? [])) page = n; }   /* its first song and its count: the ones further down are not on a phone's first screen (26 Dec) */ check('the album opens', !!page, page ? '' : (dump() ?? []).map((x) => label(x)).filter(Boolean).slice(0, 12).join(' | '));
  const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(700)) if (f()) return true; return false; };
  const got = await until(() => new Set(asked).size >= 8, 60000); step('2-album');
  check('its missing songs are asked for without a tap', got, `${asked.length}: ${asked.slice(0, 14).join(' | ')}`);
  check('not the ones that are here', !asked.some((t) => /^(Get Lucky|Contact)$/i.test(t)), asked.join(' | '));
  const seen = new Set(); let words = []; for (let i = 0; i < 6; i++) { const l = (dump() ?? []).map(label).filter(Boolean); l.forEach((x) => seen.add(x)); words.push(...l.filter((x) => /Finding|Fetch|Not downloaded|Downloading|Searching|Queued|Download all|Couldn't|Streaming|^Download /i.test(x))); sh('input swipe 540 1700 540 1000 500'); await sleep(1000); }
  step('3-album-end');
  check('the whole track list is there', ['Get Lucky', 'Contact', 'Within', 'Motherboard'].every((t) => [...seen].some((x) => x.startsWith(t))), [...seen].slice(0, 40).join(' | '));
  check('no word and no button on them', words.length === 0, [...new Set(words)].join(' | '));

  // the page on every size, from its top (25 Dec)
  for (let i = 0; i < 8; i++) { sh('input swipe 540 700 540 1900 200', { quiet: true }); await sleep(300); }
  await fitsEverywhere({ name: 'album', there: /^(Get Lucky|Contact|Within|Motherboard)/, check, shots: SHOTS });

  // an album that is not in the library is the same page: Shuffle, Share and More beside Play, its songs with a heart and their length, and it plays (4l0, 3h9)
  for (let i = 0; i < 4 && !(dump() ?? []).some((x) => /EditText/.test(x.cls) || /^Songs, albums/.test(label(x))); i++) { await tapWord(/^Search$/, 1900); await sleep(1500); }
  await tapWord(/^Clear search$/); await sleep(800); { const q = (dump() ?? []).find((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)); if (q) tapAt(q.cx, q.cy); }
  await sleep(800); typeText('daft punk discovery'); await sleep(1500); key('KEYCODE_BACK'); await sleep(4000);
  let on = null; for (let i = 0; i < 9 && !on; i++) { on = (dump() ?? []).find((x) => /^Discovery, Album by Daft Punk$/.test(label(x)) && x.cy > 350 && x.cy < 2050); if (!on) { sh('input swipe 540 1700 540 900 500'); await sleep(900); } }
  if (on) tapAt(on.cx, on.y1 + 60);
  const theirs = await waitUi((n) => n.some((x) => /^One More Time/.test(label(x))) && has(n, 'Shuffle'), 30000, 900); step('4-online-album'); check('an online album: its songs carry no word either', !(dump() ?? []).some((x) => /^Streaming$/.test(label(x))));
  if (check('an album that is not in the library opens as an album page', !!theirs, texts().slice(0, 30).join(' | '))) {
    const u = theirs; check('with Share and More', has(u, 'Share') && has(u, 'More')); check('its songs have a heart and their length', u.some((x) => /^(Like|Add to liked)/i.test(label(x))) && u.some((x) => /^\d:\d\d$/.test(label(x))), u.map(label).filter(Boolean).slice(0, 40).join(' | '));
    // its count is the count of its rows (4x8), read from the top to the foot by the album's own song names (by the length beside them two were passed over: one of ten minutes, and one that is a file of ours)
    { const NAMES = ['One More Time', 'Aerodynamic', 'Digital Love', 'Harder, Better, Faster, Stronger', 'Crescendolls', 'Nightvision', 'Superheroes', 'High Life', 'Something About Us', 'Voyager', 'Veridis Quo', 'Short Circuit', 'Face to Face', 'Too Long'];
      const rows = new Set(); let said = 0; for (let i = 0; i < 16 && (!said || rows.size < said); i++) { const v = dump() ?? []; said ||= Number(v.map(label).join(' | ').match(/(\d+) songs/)?.[1] ?? 0);
        for (const x of v) { const name = NAMES.find((n) => x.text === n || x.text?.startsWith(n + ' (')); if (name) rows.add(name); }
        sh('input swipe 540 1600 540 1150 900'); await sleep(900); }
      check('an online album says as many songs as it shows', said > 5 && rows.size === said, `${said} said, ${rows.size} rows: ${[...rows].join(' | ')}`);
      for (let i = 0; i < 10; i++) { sh('input swipe 540 700 540 1900 200', { quiet: true }); await sleep(300); } }
    await fitsEverywhere({ name: 'online-album', there: /^(One More Time|Aerodynamic|Digital Love)/, check, shots: SHOTS });
    await tapWord(/^Aerodynamic/); const bar = await waitUi((n) => n.some((x) => /^Pause$/.test(label(x))), 30000, 900); step('5-online-plays');
    check('a tap plays a song of it', !!bar && bar.some((x) => /^Aerodynamic/.test(label(x)) && x.cy > 1700), texts().slice(-12).join(' | '));
    // that one is in the library, on another album: the library's own file is what is played (4x8)
    { const own = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: TOKEN })).json()).Items.find((x) => x.Name === 'Aerodynamic');
      let streamed = []; for (let i = 0; i < 20; i++) { streamed = (await (await fetch(`${MOCK}/__stats`)).json()).streamOrder ?? []; if (streamed.includes(own?.Id)) break; await sleep(700); }
      check('a song of it that the library has plays from the library', !!own && streamed.includes(own.Id), `${own?.Id} in ${streamed.join(' ')}`); }
  }

  // a FLACie share link typed into Search opens as a page of its own, with songs that are here and songs that are not (4l7)
  const made = await (await fetch(`${WEBURL}/api/share`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ kind: 'playlist', name: 'Evening drive', entries: [{ t: 'Get Lucky', a: 'Daft Punk' }, { t: 'Contact', a: 'Daft Punk' }, { t: 'Within', a: 'Daft Punk' }] }) })).json();
  await tapWord(/^Search$/, 1900); await sleep(1500); await tapWord(/^Clear search$/); await sleep(800);
  { const b = (dump() ?? []).find((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)); if (b) tapAt(b.cx, b.cy); }
  await sleep(800); typeText(`http://10.0.2.2:${WEB}/s/${made.id}`);
  const shared = await waitUi((n) => has(n, 'Evening drive') && has(n, 'Shuffle'), 25000, 900); await sleep(2500); step('6-shared');
  check('a share link opens as a page of its own', !!shared, texts().slice(0, 25).join(' | '));
  check('its songs are all there', ['Get Lucky', 'Contact', 'Within'].every((t) => texts().some((x) => x.startsWith(t))), texts().slice(0, 40).join(' | '));

  const failed = results.filter((x) => !x).length; console.log(`album-missing: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
