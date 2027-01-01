// Invites on the phone (owner, 17 Dec, 2c6: "…"), end to end on the emulator beside a real
// FLACie Web: Dad (a second person on the mock) invites the phone to a live station: the notification, the notice at the top, Not now, Join; then the phone
// invites Dad from the station strip and Dad's open line hears it.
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
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/invites'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[invites]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. Kokoro's stand-in: every line is the same real clip, made as slowly as the real one
  const clip = fs.readFileSync(path.join(here, 'dj-voice-sample.mp3'));
  let said = 0;
  const voice = http.createServer((req, res) => { if (req.url === '/healthz') { req.resume(); return res.end('ok'); } /* at once, as the real voice: FLACie Web waits 3 s for it */ req.resume(); req.on('end', () => setTimeout(() => { said++; res.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': clip.length }); res.end(clip); }, VOICE_MS)); }).listen(VOICE, '127.0.0.1');

  // 3. FLACie Web with the DJ: Kokoro's voice (no Cloudflare), its own data folder
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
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
  const people = await (await fetch(`${WEBURL}/api/people`, { headers: DAD })).json();
  const me = people.find((p) => p.name === 'tester');
  check('Dad can invite the phone (its account is listed)', !!me, JSON.stringify(people));
  const all = await (await fetch(`${WEBURL}/api/stations`, { headers: TOKEN })).json();
  const st = all[0]; log('station', st?.id, st?.name);
  const send = () => fetch(`${WEBURL}/api/invites`, { method: 'POST', headers: DAD, body: JSON.stringify({ to: me.id, kind: 'station', what: st.id, name: st.name }) });

  // 1. an invite comes in: the notice at the top at once, and a notification with Join and Not now
  let r = await send(); check('the invite is sent', r.status === 200, String(r.status));
  ui = await waitUi((n) => n.some((x) => /Dad invited you/.test(label(x))), 15000, 600);
  check('the notice drops in at the top', !!ui && ui.some((x) => /Dad invited you · live station/.test(label(x)) && x.cy < 700), texts().filter((x) => /invited/.test(x)).join(' | '));
  await sleep(900); step('1-notice');
  const notes = String(sh('dumpsys notification --noredact', { quiet: true }) ?? '');
  check('a notification says so, with Join and Not now', notes.includes(`Dad invited you to ${st.name}`) && /Join/.test(notes) && /Not now/.test(notes));
  // 2. Not now: gone, here and on the server
  await tapWord(/^Not now$/); await sleep(1500);
  check('Not now clears it', !texts().some((x) => /Dad invited you/.test(x)));
  // 2b. Together (owner, 18 Dec, 2h0): Not now leaves the invite waiting there; its tile in the Library, Jams under Together (3m4), has a red dot; the cross puts it away
  check('Library is open', await tapWord(/^Library$/, 1500)); await sleep(2500);
  { const u = dump() ?? []; step('2b-library');
    check("Library's Jams tile has a red dot and says that one waits", u.some((x) => label(x) === 'Jams') && u.some((x) => /^1 invite waiting$/.test(label(x))) && u.some((x) => label(x) === 'Something waiting'), u.map(label).filter(Boolean).slice(0, 40).join(' | ')); }
  // (Together is the heading over it: pressed, it opened nothing, and it was called open, 27 Dec)
  check('Together opens', await tapWord(/^Jams$/) && !!await waitUi((x) => x.some((y) => label(y) === 'Invites for you'), 12000, 700)); await sleep(1500); step('2c-together');
  check('the invite waits on Together', texts().includes(st.name) && texts().some((x) => x.startsWith('Dad · Live station')), texts().slice(0, 30).join(' | '));
  check('put away', await tapWord(new RegExp('^Put away the invite to '))); await sleep(2000);
  check('Together says where invites will wait', texts().some((x) => /it waits here/.test(x)));
  await tapWord(/^Home$/, 1500); await sleep(1500);
  // 3. FLACie in the background: the invite pops up as a notification; back in FLACie, the notice is there too, and Join
  key('KEYCODE_HOME'); await sleep(1500);
  r = await send(); await sleep(4000); step('2a-away');
  const away = String(sh('dumpsys notification --noredact', { quiet: true }) ?? '');
  check('away from FLACie the notification comes', away.includes(`Dad invited you to ${st.name}`));
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(2500);
  // and with FLACie open, a new invite does not pop a notification over the notice
  r = await send(); await sleep(2500);
  r = await send(); await waitUi((n) => n.some((x) => /Dad invited you/.test(label(x))), 15000, 600);
  await tapWord(/^Join$/); await sleep(9000); step('2-joined');
  const h = mediaSession(); const t = texts();
  check('Join puts the phone on the station', (h.description ?? '').length > 0 && h.state === 3 && t.some((x) => x.includes('LIVE') || x.includes(st.name)), (h.description ?? '') + ' / ' + t.slice(0, 12).join(' | '));
  check('the notice is gone after Join', !t.some((x) => /Dad invited you/.test(x)));
  // 4. the phone invites Dad from the station strip; Dad's open line hears it
  // (the line is held 25 s and then ends empty; an app asks again, and so does this one: on a slow emulator the list alone took longer, 1 Jan)
  let listening = true; const lineAt = Date.now();
  const heard = (async () => { let r = null; while (listening) { r = await fetch(`${WEBURL}/api/invites/wait?seen=`, { headers: DAD }).then((x) => x.json()).catch(() => null); if (r?.invites?.length) return r; log('Dad\'s line ended empty after', ((Date.now() - lineAt) / 1000).toFixed(1), 's'); await sleep(300); } return r; })();
  check('the strip has Invite', await tapWord(/^Invite$/)); await sleep(2500); step('3-list');
  check('the list says who it is for and lists Dad', texts().some((x) => x === `Invite to ${st.name}`) && texts().some((x) => x === 'Dad'), texts().slice(0, 20).join(' | '));
  const go = (dump() ?? []).find((x) => /^Invite Dad$/.test(label(x)) || x.desc === 'Invite Dad'); log('Invite Dad pressed', ((Date.now() - lineAt) / 1000).toFixed(1), 's after the line opened'); if (go) tapNode(go);
  const sent = await waitUi((n) => n.some((x) => /Invite sent to Dad/.test(label(x)) || x.desc === 'Invite sent to Dad'), 8000, 500); await sleep(600); step('4-sent');
  check('Invite turns to Sent', !!sent);
  const got = await Promise.race([heard, sleep(15000).then(() => null)]); listening = false;
  check("Dad's line hears it at once", got?.invites?.[0]?.from === 'tester' && got.invites[0].what === st.id, JSON.stringify(got));
  key('KEYCODE_BACK'); await sleep(800);

  const failed = results.filter((x) => !x).length; console.log(`invites: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
