// Sharing a playlist on the phone (owner, 17 Dec, 2d1: "…"; 1y5: new playlists
// private): a private playlist's Share sheet, Make public, Dad shared one by one; then the Jellyfin copy says so (IsPublic, Users) and so does the account.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { fitsEverywhere } from './sizes.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, openSignIn } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/share'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
// (the test server closes a line that was quiet for 5 s, just as the walk asks over it again: asked once more. Every question here may be put twice)
const ask1 = globalThis.fetch; globalThis.fetch = (u, o) => ask1(u, o).catch(() => ask1(u, o));
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[share]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const two = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=2`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } }, playlists: [{ id: 'u-road', n: 'Road trip', m: Date.now(), jf: null, pub: false,
    tracks: two.map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: (x.Artists ?? [x.AlbumArtist])[0] })).concat({ p: 'smb://nas/music/only-here.flac', t: 'Only on the NAS', a: 'Nobody Else' }) }] };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  // a playlist Dad made and shared with the tester, already in Jellyfin when the phone first syncs (1y5 gap)
  const dadId = (await (await fetch(`${MOCK}/__theirs?name=${encodeURIComponent("Dad's mix")}`)).json()).id;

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

  const jfList = async () => (await (await fetch(`${MOCK}/__playlists`)).json()).find((x) => x.Name === 'Road trip');
  const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(1500)) { const v = await f(); if (v) return v; } return null; };
  // 1. the phone keeps its Jellyfin copy private: a new playlist is the person's own
  let jl = await until(async () => { const x = await jfList(); return x && x.IsPublic === false ? x : null; }, 120000);
  check('the Jellyfin copy starts private, shared with nobody', !!jl && jl.Users.length === 0, JSON.stringify(await jfList()));
  // 2. the playlist page: Share opens Make public, then the people
  check('Library has Road trip', await tapWord(/^Library$/) && await tapWord(/^Road trip$/)); await sleep(2500);
  check('the page has Share', await tapWord(/^Share$/)); await sleep(2000); step('1-sheet');
  let t = texts();
  check('the sheet: Make public off, then Dad', t.includes('Share Road trip') && t.some((x) => x === 'Make public, off') && t.includes('Only you, and the people below') && t.includes('Dad'), t.slice(0, 25).join(' | '));
  check('a song Jellyfin does not have is no news while nobody else sees the playlist', !t.some((x) => /not on Jellyfin/.test(x)));
  check('nobody invites themselves', !t.includes('tester'));
  const dadBtn = (dump() ?? []).find((x) => label(x) === 'Share with Dad'); if (dadBtn) tapNode(dadBtn); await sleep(1200);
  check('Share turns to Shared', texts().includes('Shared with Dad, tap to stop'));
  const pubRow = (dump() ?? []).find((x) => label(x) === 'Make public, off'); if (pubRow) tapNode(pubRow); await sleep(1200); step('2-shared');
  check('Make public turns on', texts().includes('Make public, on') && texts().includes('Everyone on this server can see it'));
  check('shared now: it says one song does not reach them', !!await until(async () => texts().includes("1 song is not on Jellyfin, so other people don't get it."), 10000));
  // at 320 dp nothing is cut off: the people and the switch still read whole
  sh('wm size 720x1560', { quiet: true }); sh('wm density 360', { quiet: true }); await sleep(2500); step('3-320dp');
  t = texts(); check('at 320 dp it all still reads', t.includes('Make public, on') && t.includes('Shared with Dad, tap to stop'), t.slice(0, 20).join(' | '));
  sh('settings put system font_scale 1.3', { quiet: true }); await sleep(3500); step('3-320dp-big');
  t = texts(); check('at 320 dp with big text too', t.includes('Make public, on') && t.includes('Shared with Dad, tap to stop'), t.slice(0, 20).join(' | '));
  sh('settings put system font_scale 1.0', { quiet: true });
  sh('wm size 1840x2208', { quiet: true }); sh('wm density 360', { quiet: true }); await sleep(3500); step('3-fold');
  t = texts(); check('on an opened fold too', t.includes('Make public, on') && t.includes('Shared with Dad, tap to stop'), t.slice(0, 20).join(' | '));
  sh('wm size reset', { quiet: true }); sh('wm density reset', { quiet: true }); await sleep(2500);
  // 3. Jellyfin and the account say so (the next sync carries it)
  jl = await until(async () => { const x = await jfList(); return x && x.IsPublic === true && x.Users.some((u) => u.UserId === 'u2') ? x : null; }, 120000);
  check('the Jellyfin copy is public and shared with Dad (can play, not change)', !!jl && jl.Users.every((u) => u.CanEdit === false), JSON.stringify(await jfList()));
  const prof = await until(async () => { const r = await (await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { headers: { 'X-Emby-Token': 'mock-token' } })).json();
    const pl = JSON.parse(r.CustomPrefs?.['ipodplayer.profile'] ?? '{}').playlists?.find((x) => x.n === 'Road trip'); return pl && pl.pub === true && (pl.with ?? []).includes('u2') ? pl : null; }, 60000);
  check('the account keeps it (the web shows the same)', !!prof);

  // the server away: the sheet says that nobody sees the change yet, and it goes by itself once it is back, with nothing pressed (25 Dec, 2d1)
  const late = () => texts().some((x) => x.startsWith("Jellyfin isn't answering"));
  check('nothing is said while all went well', !late());
  await fetch(`${MOCK}/__playlists?down=1`);
  const stop = (dump() ?? []).find((x) => label(x) === 'Shared with Dad, tap to stop'); if (stop) tapNode(stop);
  check('the server away: the sheet says nobody sees it yet', !!await until(async () => late(), 30000)); step('5-late');
  check('...and does not say above it that everyone sees it', !texts().includes('Everyone on this server can see it'));
  check('and Dad still has it there', (await jfList())?.Users.some((u) => u.UserId === 'u2'));
  await fetch(`${MOCK}/__playlists?down=0`);
  check('back again: it goes by itself, Dad no longer has it', !!await until(async () => { const x = await jfList(); return x && x.Users.length === 0; }, 150000), JSON.stringify(await jfList()));
  check('and the sheet no longer says so', !!await until(async () => !late(), 20000)); step('6-gone');
  check('one playlist of that name, not two', (await (await fetch(`${MOCK}/__playlists`)).json()).filter((x) => x.Name === 'Road trip').length === 1);
  // Jellyfin says no: said as it is, not as a server that is away; the next change it takes ends it (25 Dec, 1y5)
  await fetch(`${MOCK}/__playlists?refuse=1`);
  const again = (dump() ?? []).find((x) => label(x) === 'Share with Dad'); if (again) tapNode(again);
  check('refused: the sheet says Jellyfin turned it down', !!await until(async () => texts().some((x) => x.startsWith('Jellyfin turned this change down')), 30000) && !late()); step('7-refused');
  check('...nor that everyone sees it', !texts().includes('Everyone on this server can see it'));
  await fetch(`${MOCK}/__playlists?refuse=0`);
  const off = (dump() ?? []).find((x) => label(x) === 'Shared with Dad, tap to stop'); if (off) tapNode(off);
  check('taken again: those words go', !!await until(async () => !texts().some((x) => x.startsWith('Jellyfin turned this change down')), 30000));
  key('KEYCODE_BACK'); await sleep(800);

  // 4. Dad's playlist shared with you (1y5 gap, 18 Dec): it plays here, and nothing the phone does changes or deletes it in Jellyfin
  const dadList = async () => (await (await fetch(`${MOCK}/__playlists`)).json()).find((x) => x.Id === dadId);
  // owner, 18 Dec (2g2): "…": Dad's comes under its own heading, after the tester's own playlists
  const libOk = await tapWord(/^Library$/); await sleep(2000);
  let u0 = dump() ?? [];
  for (let k = 0; k < 4 && !u0.some((y) => label(y) === "Dad's mix"); k++) { sh('input swipe 540 1700 540 900 400', { quiet: true }); await sleep(900); u0 = dump() ?? []; }
  const head = u0.find((y) => label(y) === 'Shared with you'), dads = u0.find((y) => label(y) === "Dad's mix"), road = u0.find((y) => label(y) === 'Road trip');
  check('Library: a "Shared with you" heading with Dad\'s playlist under it, yours above', libOk && !!head && !!dads && dads.cy > head.cy && (!road || road.cy < head.cy),
    JSON.stringify({ head: head?.cy, dads: dads?.cy, road: road?.cy })); step('4-shared-head');
  // (25 Dec: the phone and the web had each made a copy at the first sign-in, and Library showed the playlist three times)
  { const cards = u0.filter((y) => label(y) === 'Road trip').length; check('Library shows Road trip once', cards === 1, `${cards} times`); }
  // 5. Dad shares one more on the web, while this phone just lies there on Library: it comes by itself, and goes by itself when Dad takes it back (25 Dec, 2d1)
  const DAD = { ...TOKEN, 'X-Emby-Token': 'mock-token-dad' }, dadAt = `${MOCK}/DisplayPreferences/ipodplayer?userId=u2&client=ipodplayer`;
  const dadSays = async (change) => {
    const had = await (await fetch(dadAt, { headers: DAD })).json(), pr = JSON.parse(had.CustomPrefs?.['ipodplayer.profile'] ?? '{"v":2,"services":{},"favorites":[],"deleted":[],"hidden":[],"playlists":[]}');
    change(pr.playlists ??= []); pr.updated = Date.now();
    await fetch(dadAt, { method: 'POST', headers: DAD, body: JSON.stringify({ ...had, CustomPrefs: { ...had.CustomPrefs, 'ipodplayer.profile': JSON.stringify(pr) } }) });
    const r = await fetch(`${WEBURL}/api/account/changed`, { method: 'POST', headers: DAD, body: '{}' }); log('dad on the web:', r.status, await r.text());
  };
  const apart = () => { const x = texts(), i = x.indexOf('Shared with you'); return i < 0 ? '' : x[i + 1]; };
  check('one playlist under Shared with you to begin with', apart() === '1 playlist', apart());
  const said1 = Date.now();
  await dadSays((l) => l.push({ id: 'u-sunday', n: 'Sunday songs', m: Date.now(), jf: null, pub: false, with: ['u1'], tracks: two.map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: (x.Artists ?? [x.AlbumArtist])[0] })) }));
  const logged = webLog.length, came = !!await until(async () => apart() === '2 playlists', 60000);
  // (where it stuck: in Jellyfin, at FLACie Web or on the phone)
  if (!came) { log('in Jellyfin:', JSON.stringify((await (await fetch(`${MOCK}/__playlists`)).json()).map((x) => [x.Id, x.Name, x.Owner, x.IsPublic, x.Users?.map((u) => u.UserId)])));
    log('asked of FLACie Web since:', webLog.slice(logged).join('').split('\n').filter((l) => /Request (starting|finished)|fail|warn|xception/.test(l)).map((l) => l.trim().slice(0, 170)).slice(-25).join('\n')); }
  check('Dad shares on the web: it comes to the open phone by itself', came, `${apart()}, ${Date.now() - said1} ms`); step('8-came');
  // who made it (4k5): on its card, by the name the account has
  check('its card says who shared it', !!await until(async () => texts().some((x) => /^From\s(?!undefined).+\s·\s\d+\ssongs?$/.test(x)), 20000), texts().filter((x) => /song/.test(x)).join(' | ').slice(0, 300));
  const said2 = Date.now();
  await dadSays((l) => { for (const x of l) if (x.id === 'u-sunday') { x.with = []; x.m = Date.now(); } });
  check('Dad takes it back: gone from the open phone by itself', !!await until(async () => apart() === '1 playlist', 60000), `${apart()}, ${Date.now() - said2} ms`); step('9-went');
  check("Dad's shared playlist is in Library", !!dads && await tapWord(/^Dad's mix$/)); await sleep(2500); step('4-dads');
  check('the syncs so far sent nothing to it', (await dadList())?.writes === 0, JSON.stringify(await dadList()));
  // Dad's is his to change: no Edit in its More, and it goes from this Library alone (25 Dec)
  let del = false;
  if (await tapWord(/^More$/)) { await sleep(1200); check("somebody else's has no Edit", !texts().includes('Edit') && !texts().includes('Rename'), texts().slice(-14).join(' | '));
    for (let k = 0; k < 8 && !del; k++) { const d = (dump() ?? []).find((y) => label(y) === 'Remove from my Library' && y.cy < 2250); if (d) { tapNode(d); del = true; } else { sh('input swipe 540 1900 540 1000 400', { quiet: true }); await sleep(900); } } }
  check('Delete takes it off this phone', del && (await sleep(1200), await tapWord(/^Remove$/)));
  const gone = await until(async () => { const r = await (await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=u1&client=ipodplayer`, { headers: { 'X-Emby-Token': 'mock-token' } })).json();
    return (JSON.parse(r.CustomPrefs?.['ipodplayer.profile'] ?? '{}').deleted ?? []).includes('jf' + dadId); }, 120000);
  check('a sync went by after the delete', !!gone);
  await sleep(3000);
  const after = await dadList(), dels = await (await fetch(`${MOCK}/__listdeletes`)).json();
  check("Dad's playlist is still in Jellyfin, untouched", !!after && after.writes === 0 && !dels.includes(dadId), JSON.stringify({ after, dels }));

  // 6. who made it (4k5): on its page too, not on your own, there after a restart, and on every size (25 Dec)
  await dadSays((l) => { const s = l.find((x) => x.id === 'u-sunday'); s.with = ['u1']; s.m = Date.now() + 1; });
  const FROM = /^From\s(?!undefined)\S.*\s·\s\d+\ssongs?/;
  const toLibrary = async () => { for (let i = 0; i < 4 && !(dump() ?? []).some((x) => /^Library$/.test(label(x)) && x.cy > 1900); i++) { key('KEYCODE_BACK'); await sleep(1200); } await tapWord(/^Library$/, 1900); await sleep(2000); };
  // (each playlist's card: its name, and the line under it)
  const cards = async () => { const m = new Map(); for (let k = 0; k < 5; k++) { const t = texts(); t.forEach((x, i) => { if (/^(Road trip|Sunday songs)$/.test(x)) m.set(x, t[i + 1] ?? ''); }); if (m.size === 2) break; sh('input swipe 540 1700 540 1100 400', { quiet: true }); await sleep(900); } return m; };
  await toLibrary(); let c = new Map(); await until(async () => { c = await cards(); return FROM.test(c.get('Sunday songs') ?? ''); }, 60000);
  check('shared again: its card says From and the name', FROM.test(c.get('Sunday songs') ?? ''), JSON.stringify([...c]));
  check('your own says nobody', c.has('Road trip') && !/From\s/.test(c.get('Road trip')), JSON.stringify([...c]));
  sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await waitUi((n) => n.some((x) => /^Library$/.test(label(x))), 60000, 900);
  await toLibrary(); c = await cards(); check('there after a restart', FROM.test(c.get('Sunday songs') ?? ''), JSON.stringify([...c])); step('10-restart');
  await fitsEverywhere({ name: 'from-card', there: FROM, check, shots: SHOTS });
  // (Library stays where the sizes left it, below Road trip: cards() then looked for that one further down and went past Sunday songs, 1 Jan. From the top, and only until it can be pressed)
  await toLibrary(); for (let i = 0; i < 4; i++) { sh('input swipe 540 700 540 1700 250', { quiet: true }); await sleep(500); }
  const sunday = () => (dump() ?? []).find((x) => /^Sunday songs$/.test(label(x)) && x.cy > 350 && x.cy < 1800);
  let its = sunday(); for (let i = 0; i < 8 && !its; i++) { sh('input swipe 540 1600 540 1100 500', { quiet: true }); await sleep(1200); its = sunday(); } if (its) tapNode(its);
  check('its page opens', !!its); await sleep(2500);
  check('its page says who made it', texts().some((x) => /From\s(?!undefined)\S/.test(x)), texts().slice(0, 14).join(' | ')); step('11-page');
  await fitsEverywhere({ name: 'from-page', there: /From\s(?!undefined)\S/, check, shots: SHOTS });

  const failed = results.filter((x) => !x).length; console.log(`share: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
