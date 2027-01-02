// The radio tuner on the phone (4i4, 24 Dec), end to end on the emulator beside a real FLACie Web and pretend DAB stations: the Radio tab in Home's half circle (4m1, 4v0), the station dial on
// the Radio page (4l9: a swipe over its display, Stop, the three kinds), ON AIR in the mini bar, the dial in Now Playing; with shots, and at 320 dp, with big text and unfolded.
// Needs 'ffmpeg' (the workflow installs it when a walk names it so): Lab Sync UK sends real MP3, and without it the pretend server fell over (25 Dec).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, drag, openSignIn } from './adbui.mjs';
import { welcomeAway } from './signin-ui.mjs';

// a port of its own: the fit tool and other walks use 5391 too, and this one once joined their server's stations
const free = () => new Promise((ok) => { const s = http.createServer(); s.listen(0, '0.0.0.0', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 0)) || await free(), DIR = await free();
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/tuner'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[tuner]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

const songNames = [];
async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--covers', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. the station directory and the stations themselves: the web specs' own
  kids.push(spawn('node', [path.join(here, '..', '..', 'tests', 'web-smoke', 'mock-jellyfin.mjs')], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PORT: String(DIR), LAB_LONG_NAME: 'The Music Machine 2' } }));
  // (25 Dec: near the end every station refused its connection, and nothing said why: its last words are kept, and that it stopped)
  const dirLog = [], dir = kids.at(-1); for (const s of [dir.stdout, dir.stderr]) s.on('data', (d) => dirLog.push(String(d))); dir.on('exit', (code, sig) => dirLog.push(`STOPPED: ${code ?? sig}`));
  if (!await waitOk(`http://127.0.0.1:${DIR}/System/Info/Public`)) throw new Error('the station directory did not start');

  // 3. FLACie Web, its own data folder
  const data = path.join(here, `.data-tuner${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  // a mix of 8 songs of the library and 40 that are not in it, one of those second (4l0)
  const songs = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items.filter((x, i, l) => l.findIndex((y) => y.Name === x.Name) === i).slice(0, 8);
  songNames.push(...songs.map((x) => x.Name));
  fs.writeFileSync(path.join(data, 'radio-stations.json'), JSON.stringify({ evening: { At: new Date().toISOString(), List: [{ Id: 'evening', Name: 'Evening Radio', Lists: 3, Songs: ((mine, far) => [mine[0], far[0], ...mine.slice(1), ...far.slice(1)])(songs.map((x) => ({ Title: x.Name, Artist: x.Artists?.[0] ?? x.AlbumArtist, DurationMs: 0 })), Array.from({ length: 40 }, (_, i) => ({ Title: `Lantern ${i + 1}`, Artist: 'Nobody Here', DurationMs: 0 }))) }] } }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${DIR}/__radio`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  // (GitHub's emulator is American, and the pretend directory has one station there: a swipe had nowhere to go, 25 Dec)
  sh(`cmd locale set-app-locales ${PKG} --locales en-GB`, { quiet: true });
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  ui = await openSignIn(ui);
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
  await sleep(3000); await welcomeAway();   // (the welcome card stood over Home the whole walk, 25 Dec)
  step('signed-in');
  const results = []; const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); return ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const tapWord = async (re, below = 0) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > below), 12000, 700) ?? []).filter((y) => re.test(label(y)) && y.cy > below).pop(); if (n) tapNode(n); return !!n; };
  const hear = () => { const m = mediaSession(); return { title: (m.description ?? '').split(',')[0], playing: m.state === 3 }; };

  sh('settings put system screen_off_timeout 1800000', { quiet: true });
  // (only FLACie's own: the emulator's screen reader fell over by itself, 25 Dec)
  const crashed = () => new RegExp('Process: ' + PKG.replace('.', '\\.')).test(sh('logcat -d -s AndroidRuntime:E', { quiet: true }));
  const pic = (n) => { try { shot(path.join(SHOTS, n + '.png')); } catch { } };
  // the bar's words, not its middle: with a station on, the DJ button is there (25 Dec: the walk opened the DJ instead)
  const openPlayer = async () => { const n = (dump() ?? []).filter((x) => /Open Now Playing/.test(label(x))).pop(); if (n) tapAt(Math.round(n.x1 + n.w * .3), Math.round(n.cy - n.h * .28)); return !!await waitUi((v) => has(v, 'Close Now Playing'), 8000, 700); };   // (its title, not its middle: the word WEAK or WAITING stands there and opens a note, 25 Dec)
  // Back until Home stands there: after typing, one Back is for the keyboard and one only takes the cursor out of the box (25 Dec)
  // and it looks where it is before the next Back: one too many left FLACie, and everything after it looked at the phone's own home screen (25 Dec, 13:47)
  const inApp = () => sh('dumpsys activity activities', { quiet: true }).split('\n').some((l) => /ResumedActivity/.test(l) && l.includes(PKG));
  const onHome = (v) => !v.some((x) => /EditText/.test(x.cls) && x.cy > 400) && !v.some((x) => /^Station up: |^COMING UP$/.test(label(x))) && (!!tab(v) || v.some((x) => /^(Playlists|Quick picks|Mixes for you)$/.test(label(x))));
  const toHome = async () => { for (let i = 1; i <= 4; i++) { key('KEYCODE_BACK'); const v = await waitUi(onHome, 12000, 700); if (v) { log('Home after', i, 'x Back'); return !!tab(await top()); }
    if (!inApp()) { log('left FLACie after', i, 'x Back'); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi(onHome, 20000, 900); return false; } log('not Home after', i, 'x Back:', (dump() ?? []).map(label).filter(Boolean).slice(0, 10).join(' | ')); } return false; };
  // a station in its adverts, a song of the library over them, is still the station on: AD BREAK or MUSIC'S BACK stands where ON AIR did (25 Dec)
  const AIR = /^(ON AIR|AD BREAK|MUSIC.S BACK)$/;
  // Home's third choice (4m1): the word over the half circle, the big cover under it, and the stations round it
  const tab = (n) => (n ?? []).find((x) => label(x) === 'Radio' && x.cy < 1500), W = () => Math.max(...(dump() ?? []).map((x) => x.x2 || 0));
  const big = (n) => (n ?? []).find((x) => /^(Play|Stop|Pause) /.test(x.desc || '') && x.w - x.h > -12 && x.h > x.w * .6 /* (the player bar stands over its foot at 320 dp, 28 Dec) */ && x.w > 180 && x.cy < 1700);
  const ring = (n) => (n ?? []).filter((x) => /^Station /.test(x.desc || ''));
  const top = async () => { let n = dump(); for (let i = 0; i < 5 && !(tab(n)?.cy > 200); i++) { drag(60, 500, 60, 1000); await sleep(900); n = dump(); } return n; };
  const radio = async () => { const t = tab(await top()); if (!t) return null; tapNode(t); await sleep(1500); return (await waitUi((x) => !!big(x), 12000, 900)) ?? dump(); };   // (its half circle, not the moment before it: while Home still laid itself out after a change of size there was nothing to read, 1 Jan)
  const ADS = /Lab (Ads|Break|Two Songs|Quiet)/;
  /** Turns the half circle to another station than the one in its middle, none with adverts; gives its name. */
  const turn = async () => { const n = dump(), x = ring(n).find((q) => !ADS.test(q.desc) && !q.selected && !(big(n)?.desc ?? '').endsWith(' ' + q.desc.slice(8).split(', ')[0])); if (!x) return ''; tapNode(x); await sleep(2500); return x.desc.slice(8).split(', ')[0]; };
  // off the stations with adverts: a song of the library covers their break, and then there is no station to turn from (25 Dec)
  const calm = async () => { const n = await radio(); if (n && (!/^Stop /.test(big(n)?.desc ?? '') || ADS.test(big(n).desc)) && await turn()) { tapNode(big(dump())); await sleep(4000); } };
  // The dial (4l9): a display with the station's name and ON AIR or STOPPED, keys "Preset n: ..", arrows "Station up: .." and "Station down: ..". A swipe over the display changes station.
  const WORD = /^(ON AIR|AD BREAK|MUSIC.S BACK|STOPPED)$/;
  const airY = () => (dump() ?? []).filter((x) => WORD.test(label(x))).sort((a, b) => a.cy - b.cy)[0]?.cy ?? 900;
  const onRadio = (n) => has(n, 'Mixes') && has(n, 'Live stations') && (n ?? []).some((x) => /^(Station up: |Preset 1: |On air now: |Real stations with presenters)|^(ON AIR|STOPPED)$/.test(label(x)));
  const down = () => drag(60, 1600, 60, 900);

  // Home: Radio is there before anything was played, and nothing plays by looking
  ui = await waitUi((n) => !!tab(n), 60000, 1200); check('Home has Radio over its half circle', !!tab(ui), (ui ?? dump() ?? []).map(label).filter(Boolean).slice(0, 14).join(' | ')); pic('1-home');
  check('and no strip', !(ui ?? []).some((x) => /^Radio\. /.test(label(x))));
  ui = await radio(); check('Radio turns stations into the half circle, and nothing plays yet', /^Play /.test(big(ui)?.desc ?? '') && ring(ui).length > 0 && !hear().playing, `${big(ui)?.desc}, ${ring(ui).length} round it`); pic('1-home-radio');
  // the stations listed under the name, and Show all to every one of them (4v0: they stood behind a list button beside the name)
  { let n = dump(); if (!(n ?? []).some((x) => /^Show all/.test(label(x)))) { down(); await sleep(1500); n = dump(); }
    const rows = (n ?? []).filter((x) => /^Play /.test(x.desc || '') && x.w > 700);
    check('the stations are listed under the name, with Show all', rows.length > 0 && (n ?? []).some((x) => /^Show all/.test(label(x))), rows.map(label).join(' | ')); pic('1-home-list');
// (since 31 Dec, 4y8, the list becomes whole in its place and the page is not left)
    const all = (n ?? []).find((x) => /^Show all/.test(label(x))); if (all) tapNode(all); const less = await waitUi((u) => u.some((x) => /^Show less/.test(label(x))), 15000, 1200); check('Show all makes the list whole in its place', !!less && !onRadio(less)); }
  { await top(); let b = find(dump(), 'The Radio page'); if (!b) { down(); await sleep(1500); b = find(dump(), 'The Radio page'); } if (b) tapNode(b); }
  ui = await waitUi(onRadio, 30000, 1200);
  check('The Radio page button opens the page with its dial', !!ui); pic('2-radio');
  for (const k of ['DAB radio', 'Live stations', 'Mixes']) check(`a kind: ${k}`, has(ui, k));
  // the dial: a swipe to the left goes on to a later station, which plays
  let y = airY(); await sleep(1500);
  drag(700, y, 380, y); ui = await waitUi((n) => has(n, 'ON AIR'), 20000, 700);
  check('a swipe along the dial starts the station it stops on', !!ui); await sleep(2500); pic('3-tuned'); const first = hear();
  check('and it is heard', first.playing, JSON.stringify(first));
  // (its name: on the page's own Stop button, else on the preset key that is lit. Since the keys carry the names (5c1) that button is below the screen, and the
  // lit state stands on the key while its words stand on a node inside it)
  const inside = (k, x) => x.cx >= k.x1 && x.cx <= k.x2 && x.cy >= k.y1 && x.cy <= k.y2;
  const nowName = () => { const n = dump() ?? [], lit = n.filter((x) => x.selected || x.checked); return n.map(label).map((l) => /^Stop (.+)$/.exec(l)?.[1]).find(Boolean) ?? n.filter((x) => lit.some((k) => inside(k, x))).map((x) => /^Preset \d+: (.+)$/.exec(label(x))?.[1]).find(Boolean) ?? ''; };
  const a = nowName(); y = airY(); drag(700, y, 380, y); await sleep(4000); const b = nowName(); check('another swipe, another station', !!b && a !== b, `${a} > ${b}`);
  down(); await sleep(1500); ui = dump(); const stop = (ui ?? []).find((x) => label(x) === `Stop ${b}`); check('Stop is there', !!stop); if (stop) { tapNode(stop); await sleep(2500); check('Stop stops it', !hear().playing); }
  drag(60, 900, 60, 1600); await sleep(1500);
  // the other kinds
  { const k = (dump() ?? []).filter((x) => label(x) === 'Live stations').sort((m, n) => m.cy - n.cy)[0]; if (k) tapNode(k); await sleep(2500);   // (the kind at the top: the heading further down has the same words, 25 Dec)
    pic('4-live-stations'); check('Live stations says what it is', has(dump(), 'always playing')); }
  if (await tapWord(/^Mixes$/)) { await sleep(2000); pic('5-mixes'); check('Mixes says what it is', has(dump(), 'only for you')); }
  // a mix's page (4l0): one catalog. Nothing on it says which songs are files here, Play plays the mix, and a song that is no file here is played like any other
  { const f = (dump() ?? []).find((x) => /EditText/.test(x.cls)); if (f) { tapNode(f); await sleep(800); typeText('evening'); await sleep(2500); key('KEYCODE_BACK'); await sleep(1000); }
    // (the mix stands under the stations found, and GitHub's phone finds real ones: down to it, 25 Dec)
    const row = (n) => (n ?? []).find((x) => /^evening Radio$/i.test(label(x)) && x.cy < 1850); await waitUi((n) => row(n) || has(n, 'Play '), 15000, 800);
    let n = dump(); for (let i = 0; i < 25 && !row(n); i++) { drag(60, 1700, 60, 700); await sleep(700); n = dump(); }
    const card = row(n); if (card) tapNode(card); ui = await waitUi((v) => has(v, 'COMING UP') && has(v, 'Lantern 1'), 25000, 900); await sleep(2500); pic('5-station'); ui = dump() ?? [];
    check('the mix opens, with a song that is no file here among its first', !!card && has(ui, 'COMING UP') && has(ui, 'Lantern 1'), ui.map(label).filter(Boolean).slice(0, 12).join(' | '));
    const words = ui.map(label).filter((x) => /in (my|your) library|stream|songs (I|you) have|Recently downloaded/i.test(x)); check('nothing on it says which songs are here and which are not', ui.length > 0 && !words.length, words.join(' | '));
    const go = (dump() ?? []).filter((x) => label(x) === 'Play').sort((m, n) => m.cy - n.cy)[0]; if (go) tapNode(go);   // (the page's own: the bar at the foot has a Play too, 25 Dec)
    if (go) { await sleep(3500); check('Play plays it from its first song', hear().playing && hear().title === songNames[0], JSON.stringify(hear())); } else check('Play plays it from its first song', false, 'no Play');
    if (await tapWord(/^Lantern 1$/)) { let t = ''; for (let i = 0; i < 12 && t !== 'Lantern 1'; i++) { await sleep(500); t = hear().title; } check('a song that is no file here is played too', t === 'Lantern 1', t); } else check('a song that is no file here is played too', false, 'no row');
    key('KEYCODE_BACK'); await waitUi((v) => v.some((x) => /EditText/.test(x.cls)), 8000, 700); for (let i = 0; i < 25 && !(dump() ?? []).some((x) => /EditText/.test(x.cls)); i++) { drag(60, 700, 60, 1700); await sleep(500); }
    const x = (dump() ?? []).find((q) => /EditText/.test(q.cls)); if (x) { tapNode(x); await sleep(500); key('KEYCODE_MOVE_END'); key('KEYCODE_DEL '.repeat(12)); await sleep(800); key('KEYCODE_BACK'); await sleep(1500); } }
  await tapWord(/^DAB radio$/); await sleep(1500);
  y = airY(); drag(380, y, 700, y); await sleep(4500); const c = nowName() || hear().title;   // (a station past the sixth has no key to be lit: its name is the one the phone says it plays)
  // Home again: the station that is on is in the middle, and one tap on it stops it
  check('Back goes Home', await toHome()); await sleep(1500); pic('6-home-on-air'); ui = await radio();
  check('Radio has the station on air in its middle', !!c && (big(ui)?.desc ?? '') === `Stop ${c}`, `${big(ui)?.desc} / ${c}`); pic('6-home-radio');
  // (4v0: its name stands under the cover, the cover says Stop, and ON AIR stands on its row where the list shows it: it has the first four)
  { if (!has(ui, 'Show all')) { down(); await sleep(1500); } const n = dump() ?? [], listed = n.some((x) => x.desc === `Play ${c}` && x.w > 700);
    check('it says it is on the air', !!c && n.some((x) => x.text === c) && (!listed || has(n, 'ON AIR')), `listed ${listed}: ${n.map(label).filter(Boolean).slice(0, 24).join(' | ')}`); ui = await radio(); }
  let m = big(ui); if (m) { tapNode(m); await sleep(3000); check('one tap stops it', !hear().playing); m = big(dump()); check('and Play stands there', /^Play /.test(m?.desc ?? ''), m?.desc); if (m) tapNode(m); await sleep(4000); check('and one tap plays it again', hear().playing); }
  { const t = await turn(), n = dump(); check('turned to another one, the first plays on', !!t && big(n)?.desc === `Play ${t}` && hear().playing, `${t} / ${big(n)?.desc}`); if (t) { tapNode(big(n)); await sleep(3000); const v = (await waitUi((x) => big(x)?.desc === `Stop ${t}`, 15000, 900)) ?? dump(); pic('6-home-pressed'); check('one tap plays that one, and it stays in the middle', big(v)?.desc === `Stop ${t}` && hear().playing, `${big(v)?.desc} / ${t}`); pic('6-home-other'); } }
  const dialSeen = (x) => /^Station up: /.test(label(x)) && x.cx > 0 && x.cx < 1080 && x.cy > 0 && x.cy < 2300 && x.w > 40;   // (one's page waits beside or under the cover's, out of sight: that is no dial on it, 27 Dec)
  // Up next: the small dial at its top, and none on the page with the cover (4s2)
  await calm(); check('the bar opens Now Playing', await openPlayer()); await sleep(3000); pic('7-player'); ui = dump(); check("the cover's page has no dial", !!ui && !ui.some(dialSeen), JSON.stringify(ui?.find((x) => /^Station up: /.test(label(x))) ?? null));
  // 5b9: a station in the Simple view, pictured (no moving meter between its name and the buttons)
  { const s = find(dump(), 'Simple view'); if (s) tapNode(s); await sleep(3000); pic('7-player-simple'); const full = find(dump() ?? [], 'Full view'); check("a station's Simple view opens", !!full); if (full) tapNode(full); await sleep(2500); }
  const upNext = async () => { const tip = (dump() ?? []).find((x) => /^Swipe sideways/.test(label(x))); if (tip) { tapNode(tip); await sleep(900); } let line = (dump() ?? []).filter((x) => /^UP NEXT/.test(label(x))).pop();
    if (!line) { const more = find(dump(), 'More'); if (more) { tapNode(more); await sleep(1500); } line = (dump() ?? []).find((x) => /^Up next$/.test(label(x)));
      // (a station of your own library has no line with what comes, and there Up next is a step further in, under Player options; 28 Dec)
      if (!line) { const o = (dump() ?? []).find((x) => /^Player options/.test(label(x))); if (o) { tapNode(o); await sleep(1800); line = (dump() ?? []).find((x) => /^Up next/.test(label(x))); } } } if (line) tapNode(line); await sleep(2500); };
  await upNext(); pic('7-upnext'); ui = dump(); const dial = (ui ?? []).find(dialSeen); check('Up next has the dial', !!dial, (ui ?? []).map(label).filter(Boolean).slice(0, 14).join(' | '));
  if (dial) {
    // (which station is on shows in the arrow that leads on from it)
    const name = () => (dump() ?? []).map(label).map((l) => /^Station up: (.+)$/.exec(l)?.[1]).find(Boolean) ?? null;
    const was = name(); let at = airY(); drag(700, at, 420, at); await sleep(4500); const is = name();
    check('it changes the station there too', !!is && is !== was, `${was} > ${is}`); pic('8-player-next');
    // swipe after swipe, round past the last station (4l9: the dial goes round): the player does not turn to its next page
    for (let i = 0; i < 4; i++) { at = airY(); drag(800, at, 200, at); await sleep(2500); }
    check('swipe after swipe stays on the dial', (dump() ?? []).some(dialSeen)); pic('8-dial-end'); }
  key('KEYCODE_BACK'); await sleep(1500); await calm();
  // other sizes: Home, Radio and the player
  for (const [n, size, dens, font] of [['320', '720x1280', 360, 1.0], ['320-big', '720x1280', 360, 1.3], ['s22-big', '1080x2340', 480, 1.3], ['open', '1812x2176', 400, 1.0]]) {
    sh(`wm size ${size}`); sh(`wm density ${dens}`); sh(`settings put system font_scale ${font}`); await sleep(5000);
    ui = await waitUi((x) => !!tab(x) || x.some((q) => /^Home$/.test(label(q))), 20000, 900); if (!tab(ui)) { await tapWord(/^Home$/); await sleep(2000); }
    ui = await radio(); pic(`9-${n}-home`); const s = big(ui), w = W();
    const open = find(ui, 'The Radio page') ?? await (async () => { sh(`input swipe ${w >> 1} ${Math.round(w * 1.1)} ${w >> 1} ${Math.round(w * .5)} 500`); await sleep(1500); return find(dump() ?? [], 'The Radio page'); })();   // (under the bar on the smallest screen)
    check(`${n}: Radio is on Home, its stations round the cover, none past the edge`, !!s && ring(ui).length > 0 && ring(ui).every((x) => x.x1 >= 0 && x.x2 <= w), `${s?.desc}, ${ring(ui).length}`);
    check(`${n}: the Radio page button is there`, !!open); if (!open) continue;
    // (found again and pressed again: a song that starts moves the page, and a press where it stood a moment before met nothing; 28 Dec)
    const dialOn = () => waitUi(onRadio, 9000, 900);
    let on = null; for (let i = 0, at = open; i < 3 && !on; i++, at = find(dump() ?? [], 'The Radio page')) if (at) { tapNode(at); on = await dialOn(); }
    pic(`9-${n}-radio`); check(`${n}: the dial is on Radio`, !!on); if (!on) continue;
    await openPlayer(); await sleep(3000); pic(`9-${n}-player`); key('KEYCODE_BACK'); await sleep(1200); key('KEYCODE_BACK'); await sleep(1500);
  }
  sh('wm size reset'); sh('wm density reset'); sh('settings put system font_scale 1.0');
  check('nothing stopped the app', !crashed(), sh('logcat -d -s AndroidRuntime:E', { quiet: true }).slice(0, 500));
  // why a station waited: what the app thought of the line, and what the server said (25 Dec)
  if (!results.every(Boolean)) { log('app:', sh('logcat -d', { quiet: true }).split('\n').filter((l) => /FLACieDiag/.test(l)).slice(-40).join('\n').slice(-6000)); log('stations:', dirLog.join('').slice(-1200)); log('server:', webLog.join('').split('\n').filter((l) => /radio|fail|error/i.test(l)).slice(-12).join('\n').slice(-1800)); }
  console.log(`${results.filter(Boolean).length} of ${results.length}`); stopAll(); process.exit(results.every(Boolean) ? 0 : 1);
}
main().catch((e) => { log(e.stack || e); stopAll(); process.exit(1); });
