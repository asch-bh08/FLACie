// The sweep's phone check for S14 (docs/audit-sweep-list-2026-12-19.md, queue 2c6): an invite to a JAM, not a station, end to end on the emulator
// beside a FLACie Web of this checkout (--pub, else the web specs' .pub-smoke): Dad starts a Jam and invites the phone (the notice, the notification,
// Join, both in the Jam on its page), then the phone invites Dad from the Jam page and Dad's open line hears it. The mock's Jams: mock.mjs /__jam.
// Started by run-android.ps1 -Driver sweep-jam-android.mjs. Setup as invites-android.mjs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, openSignIn } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/sweep-jam'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[sweep-jam]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  await fetch(`${MOCK}/__jam?on=1`);   // the mock's Jams (SyncPlay) switched on
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. Kokoro's stand-in: every line is the same real clip, made as slowly as the real one
  const clip = fs.readFileSync(path.join(here, 'dj-voice-sample.mp3'));
  let said = 0;
  const voice = http.createServer((req, res) => { if (req.url === '/healthz') { req.resume(); return res.end('ok'); } /* at once, as the real voice: FLACie Web waits 3 s for it */ req.resume(); req.on('end', () => setTimeout(() => { said++; res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': clip.length }); res.end(clip); }, VOICE_MS)); }).listen(VOICE, '127.0.0.1');

  // 3. FLACie Web with the DJ: Kokoro's voice (no Cloudflare), its own data folder
  const data = path.join(here, `.data-sweep${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.resolve(here, arg('pub', fs.existsSync(path.join(here, '..', '..', 'tests', 'web-smoke', '.pub-smoke')) ? '../../tests/web-smoke/.pub-smoke' : '.pub-dj')), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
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
  step('signed-in');
  const results = []; const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); return ok; };
  const texts = () => (dump() ?? []).map(label).filter(Boolean);
  const tapWord = async (re, below = 0) => { const n = (await waitUi((x) => x.some((y) => re.test(label(y)) && y.cy > below), 12000, 700) ?? []).filter((y) => re.test(label(y)) && y.cy > below).pop(); if (n) tapNode(n); return !!n; };
  // the second listener: the same server, another device (what the web or a second phone does)
  const other = async (id, act, q = {}) => (await fetch(`${WEBURL}/api/stations/${id}/${act}?${new URLSearchParams({ p: 'other', ...q })}`, { method: 'POST', headers: TOKEN })).json();
  const hear = () => { const m = mediaSession(); return { title: (m.description ?? '').split(',')[0], playing: m.state === 3 }; };
  const on = async (title, ms = 20000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(400)) if (hear().title === title) return true; return false; };

  const DAD = { 'X-Emby-Token': 'mock-token-dad', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
  const DADJF = { Authorization: 'MediaBrowser Client="test", Device="test", DeviceId="dad", Version="1", Token="mock-token-dad"', 'content-type': 'application/json' };
  const jamState = async () => (await fetch(`${MOCK}/__jam`)).json();
  const people = await (await fetch(`${WEBURL}/api/people`, { headers: DAD })).json();
  const me = people.find((p) => p.name === 'tester');
  check('Dad can invite the phone (its account is listed)', !!me, JSON.stringify(people));
  // the phone's line to Jellyfin is open (the Jam's news comes on it)
  for (let i = 0; i < 40 && !((await jamState()).sockets.tester > 0); i++) await sleep(500);
  check("the phone's socket to Jellyfin is open", (await jamState()).sockets.tester > 0, JSON.stringify(await jamState()));
  // 1. Dad starts a Jam (on Jellyfin, as his web or phone would) and invites the phone to it
  await fetch(`${MOCK}/SyncPlay/New`, { method: 'POST', headers: DADJF, body: JSON.stringify({ GroupName: "Dad's Jam" }) });
  const g = (await jamState()).groups[0]; log('Jam', JSON.stringify(g));
  const r = await fetch(`${WEBURL}/api/invites`, { method: 'POST', headers: DAD, body: JSON.stringify({ to: me.id, kind: 'jam', what: g.id, name: g.name }) });
  check('the Jam invite is sent', r.status === 200, String(r.status));
  ui = await waitUi((n) => n.some((x) => /Dad invited you/.test(label(x))), 15000, 600);
  check('S14: the notice drops in at the top, for a Jam', !!ui && ui.some((x) => /Dad invited you · Jam/.test(label(x)) && x.cy < 700), texts().filter((x) => /invited/.test(x)).join(' | '));
  await sleep(900); step('s14-1-notice');
  const notes = String(sh('dumpsys notification --noredact', { quiet: true }) ?? '');
  check("S14: a notification says so, with Join and Not now", notes.includes("Dad invited you to Dad's Jam") && /Join/.test(notes) && /Not now/.test(notes));
  // 2. Join: the phone is in Dad's Jam, on Jellyfin and on its Jam page
  await tapWord(/^Join$/); await sleep(4000);
  const after = await jamState();
  check("S14: Join puts the phone in Dad's Jam (on the server)", after.groups.some((x) => x.id === g.id && x.people.includes('tester') && x.people.includes('Dad')), JSON.stringify(after.groups));
  check('S14: the notice is gone after Join', !texts().some((x) => /Dad invited you/.test(x)));
  // the Jam page: Library, Together, the Jam tile
  check('Library is open', await tapWord(/^Library$/, 1500)); await sleep(2500);
  sh('input swipe 540 1700 540 1000 400'); await sleep(1200);   // (Together's tiles stand below Radio)
  check('the Jam page opens', await tapWord(/^Jams$/)); await sleep(2500); step('s14-2-in-the-jam');
  { const t = texts(); check("S14: the phone's page Together shows Dad's Jam as its own", t.includes("Dad's Jam") && t.includes('Your jam'), t.slice(0, 30).join(' | ')); }
  // 3. the phone invites Dad from the Jam page; Dad's open line hears it
  const heard = fetch(`${WEBURL}/api/invites/wait?seen=`, { headers: DAD }).then((x) => x.json());
  check('the Jam page has Invite', await tapWord(/^Invite$/)); await sleep(2500); step('s14-3-list');
  check('S14: the list says it is for the Jam and lists Dad', texts().some((x) => x === "Invite to Dad's Jam") && texts().some((x) => x === 'Dad'), texts().slice(0, 20).join(' | '));
  const go = (dump() ?? []).find((x) => /^Invite Dad$/.test(label(x)) || x.desc === 'Invite Dad'); if (go) tapNode(go);
  const sent = await waitUi((n) => n.some((x) => /Invite sent to Dad/.test(label(x)) || x.desc === 'Invite sent to Dad'), 8000, 500); await sleep(600); step('s14-4-sent');
  check('S14: Invite turns to Sent', !!sent);
  const got = await Promise.race([heard, sleep(15000).then(() => null)]);
  check("S14: Dad's line hears the Jam invite", got?.invites?.[0]?.from === 'tester' && got.invites[0].kind === 'jam' && got.invites[0].what === g.id, JSON.stringify(got));
  key('KEYCODE_BACK'); await sleep(800);
  // the Jam's own page, from its tile there: who is in it
  await tapWord(/^Start a Jam$/); await sleep(2500); step('s14-5-the-jam');
  { const t = texts(); check("S14: Dad's Jam has both in it", t.includes("Dad's Jam") && t.includes('IN THE JAM') && t.includes('Dad') && t.includes('tester'), t.slice(0, 30).join(' | ')); }

  const failed = results.filter((x) => !x).length; console.log(`sweep-jam: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
