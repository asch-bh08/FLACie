// Long lists on the phone start short and open by a press (1f5): Search's songs, Radio's stations, and the songs of a mix's own page. Show more, then more,
// then all of them. The FLACie Web it runs has a mix made beforehand (radio-stations.json) and nine pretend stations.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, shot } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/lists-more'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[lists]', ...a);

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
  const dir = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(list.filter((x) => x.name.toLowerCase().includes((new URL(req.url, 'http://x').searchParams.get('name') ?? '').toLowerCase())))); })   // (by name, as the real one: with every station under any word, Make a mix was far below them)
   .listen(STN, '127.0.0.1');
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
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  tapNode(find(ui, 'Sign in with Jellyfin'));
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
  const field = ui?.find((n) => /EditText/.test(n.cls));
  // the field may hold a suggested address: cleared first, and typed again until it reads right (as v1-shots.mjs does)
  const addr = `http://10.0.2.2:${PORT}`;
  for (let i = 0; i < 4; i++) {
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    typeText(addr); await sleep(1000);
    if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === addr)) break;
  }
  key('KEYCODE_BACK'); await sleep(800);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  tapNode(find(ui, 'Sign in with Quick Connect'));
  await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  const step = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  const results = []; const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); return ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const tapWord = async (re, below = 0) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > below), 12000, 700) ?? []).filter((y) => re.test(label(y)) && y.cy > below).pop(); if (n) tapNode(n); return !!n; };

  const all = (re) => (dump() ?? []).filter((x) => re.test(label(x)));
  const down = () => sh('input swipe 540 1700 540 900 500');
  // the button under a list, scrolled to; what it says, or null when the list has none
  const MORE = /^(Show more|Show even more|Show all \d+|Show fewer songs)$/;
  let looks = 0;   // (what it saw on the way down, when there is no button)
  const more = async (tries = 14) => { for (let i = 0; i < tries; i++) { const b = all(MORE).find((x) => x.cy > 300 && x.cy < 2050); if (b) return b; if (i % 3 === 2) step(`more-${++looks}`); down(); await sleep(900); } step(`more-${++looks}-none`); return null; };
  const waitMore = async (re) => { for (let i = 0; i < 14; i++) { const b = all(re).find((x) => x.cy > 300 && x.cy < 2050); if (b) return b; down(); await sleep(900); } step('no-button'); return null; };
  // Back puts the keyboard away, but with none up it leaves the page
  const keyboardAway = async () => { if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }) ?? '')) key('KEYCODE_BACK'); await sleep(1500); };
  const RADIO = /^Radio\. /;   // Home's radio strip
  await sleep(12000);   // the library and the account sync (FLACie Web's address)

  // 1. Search: more than four songs called this
  check('Search opens', await tapWord(/^Search$/, 1900)); await sleep(1500);
  { const sb = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
    const box = (sb ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (sb ?? []).find((x) => /EditText/.test(x.cls)); if (box) tapAt(box.cx, box.cy); }
  await sleep(800); typeText('song 1'); await sleep(1500); await keyboardAway(); await sleep(1500); step('1-search');
  // (beside a Top result the few songs end in See all songs, which opens them all; else in Show more)
  { const first = await waitMore(/^(Show more|See all songs)$/); check('Search: the songs end in a button that opens the rest', !!first, first ? label(first) : 'no button');
    if (first) { tapNode(first); await sleep(2500); const s = new Set(); for (let i = 0; i < 5 && s.size < 8; i++) { for (const x of texts()) { const m = /^Song \d+$/.exec(x); if (m) s.add(m[0]); } down(); await sleep(900); } step('1-search-more'); check('Search: a press shows more of them', s.size >= 8, `${s.size} songs`); } }

  // 2. Radio's stations
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  check('Home opens', await tapWord(/^Home$/, 1900)); await sleep(2500);
  let radio = null; for (let i = 0; i < 8 && !radio; i++) { radio = (dump() ?? []).find((x) => RADIO.test(label(x)) && x.cy > 200 && x.cy < 2000); if (!radio) { down(); await sleep(900); } }
  if (radio) tapNode(radio); await sleep(4000); step('2-radio');
  { let b = null; for (let i = 0; i < 16 && !b; i++) { const u = dump() ?? []; b = u.some((x) => /Lab Wave \d/.test(label(x))) ? u.find((x) => MORE.test(label(x)) && x.cy > 300 && x.cy < 2050) : null; if (!b) { down(); await sleep(900); } }
    if (!b) step('2-radio-none');
    check('Radio: the stations end in Show more', !!b, b ? label(b) : 'no button');
    if (b) { const was = label(b); tapNode(b); await sleep(1800); const next = (dump() ?? []).filter((x) => MORE.test(label(x))).map(label); step('2-radio-more'); check('Radio: a press shows more', !next.includes(was), `${was} -> ${next.join(',') || 'all shown'}`); } }

  // 3. a mix's own page: three songs, six, then all twenty (it stopped at forty with no button before)
  // (all of the field in sight, under the page's bar: its first edge was enough, and the press went beside it. Then the word is read back)
  const field2 = () => all(/^Find a station or make a mix$/).filter((x) => x.cy > 340).pop(), typed = () => (dump() ?? []).some((x) => /testmix/.test(x.text ?? ''));
  for (let i = 0; i < 30 && !field2(); i++) { sh('input swipe 540 700 540 1900 300'); await sleep(900); }
  step('3-field'); check("back up at Radio's search field", !!field2());
  for (let i = 0; i < 3 && !typed(); i++) { const f = field2(); if (f) tapAt(f.cx, f.cy); await sleep(1500); typeText('testmix'); await sleep(1500); }
  check('the word stands in it', typed()); await keyboardAway(); step('3-typed');
  { let r = null; for (let i = 0; i < 8 && !r; i++) { r = (dump() ?? []).find((x) => /^testmix Radio$/.test(label(x)) && x.cy < 2050); if (!r) { down(); await sleep(900); } } if (r) tapNode(r); }
  const head = await waitUi((n) => has(n, 'Test Mix One') && has(n, 'COMING UP'), 40000, 1200); step('3-mix');
  check('the mix opens', !!head);
  const seen = async () => { const s = new Set(); for (let i = 0; i < 12; i++) { const u = dump() ?? []; for (const x of u) { const m = /^Song \d+/.exec(label(x)); if (m && x.cy < 2000) s.add(m[0]); } const b = u.find((x) => MORE.test(label(x)) && x.cy < 2050); if (b) return { n: s.size, b }; const at = JSON.stringify(u.map(label)); down(); await sleep(900); if (JSON.stringify((dump() ?? []).map(label)) === at) break; } return { n: s.size, b: null }; };
  { const a = await seen(); check('the mix: three songs, then Show more', a.n === 3 && !!a.b && label(a.b) === 'Show more', `${a.n} songs, ${a.b ? label(a.b) : 'no button'}`);
    if (a.b) { tapNode(a.b); await sleep(1800); const c = await more(); step('3-mix-more'); check('...then Show even more', !!c && label(c) === 'Show even more', c ? label(c) : 'no button');
      if (c) { tapNode(c); await sleep(1800); const d = await more(); check('...then all of them', !!d && label(d) === 'Show all 20', d ? label(d) : 'no button');
        if (d) { tapNode(d); await sleep(1800); const e = await seen(); step('3-mix-all'); check('...and no button is left', !e.b, e.b ? label(e.b) : ''); } } } }

  // 4. the same page on every size, from its top (25 Dec)
  for (let i = 0; i < 12; i++) { sh('input swipe 540 700 540 1900 200', { quiet: true }); await sleep(300); }
  await fitsEverywhere({ name: 'station', there: /^(Test Mix One|COMING UP)$/, check, shots: SHOTS });

  const failed = results.filter((x) => !x).length; console.log(`lists-more: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
