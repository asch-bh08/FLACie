// The DJ helper on the phone (owner, 18 Dec, 2g5: "…"; 2g8: "…"): the same answers as the web, from the local FLACie Web.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, missing, mediaSession, shot, openSignIn } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
setAdb(arg('adb', '')); const SHOTS = arg('shots', 'C:/wt/android-shots/dj-helper'); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[dj-helper]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 200 songs, their sound as long as they say, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '200', '--wavsec', '345'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const two = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=2`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } }, playlists: [{ id: 'u-road', n: 'Road trip', m: Date.now(), jf: null, pub: false,
    tracks: two.map((x) => ({ p: `http://10.0.2.2:${PORT}/Audio/${x.Id}/stream?static=true`, t: x.Name, a: (x.Artists ?? [x.AlbumArtist])[0] })) }] };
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
    // downloads on and a stand-in remix address + key, so Make a version offers its styles (1o9; nothing here asks the helper for a version)
    FLACIE_DOWNLOADS: 'on', FLACIE_REMIX_URL: 'http://127.0.0.1:8499', FLACIE_REMIX_KEY: 'test-remix-key', FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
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

  const ask = async (words) => {
    if (!texts().includes('Close the DJ helper')) { const s = (dump() ?? []).filter((x) => label(x) === 'Search').sort((a, b) => b.cy - a.cy)[0]; if (!s) return false; sh(`input swipe ${s.cx} ${s.cy} ${s.cx} ${s.cy} 1000`); await sleep(1500); }
    const f = (await waitUi((x) => x.some((y) => label(y) === 'Ask the DJ how to do something' || /EditText/.test(y.cls) && y.cy > 600), 8000, 600) ?? []).filter((y) => label(y) === 'Ask the DJ how to do something' || /EditText/.test(y.cls)).sort((m, n) => n.cy - m.cy)[0];   // the helper's field is the lowest; Search's is at the top
    if (!f) return false;
    tapNode(f); await sleep(500); key('KEYCODE_MOVE_END'); for (let k = 0; k < 4; k++) key('KEYCODE_DEL '.repeat(12)); typeText(words);
    // (a busy emulator still types when the command is back, and can lose the end: the question was sent as "where is the lyri", 25 Dec)
    for (let i = 0, was = null; i < 12; i++) { const rest = missing(words, (dump() ?? []).map((y) => y.text || '')); if (rest === '') break; if (rest && rest === was) { typeText(rest); was = null; } else was = rest; await sleep(400); }
    key('KEYCODE_BACK'); await sleep(700);
    return await tapWord(/^Show me$/);
  };
  // 1. no button of its own on Home: Search held asks it (4k8, 25 Dec)
  check('Home is there with Search, without a DJ button', !!(await waitUi((x) => x.some((y) => label(y) === 'Search'), 20000, 800)) && !texts().includes('Ask the DJ how'));
  step('1-home');
  // 2. something it can't show: it says what it can
  check('asked', await ask('what is the meaning of life')); await sleep(2500);
  check('something it cannot show: it says what it can', texts().some((t) => /make a playlist/.test(t)), texts().slice(0, 30).join(' | '));
  // 3. make a playlist: Playlists opens and the light is on New playlist, with its label
  check('asked again', await ask('how do I make a playlist')); await sleep(3500);
  // (one read of a page still moving in can come back empty: four reds of a light that was there, 26 Dec)
  const u = await waitUi((x) => has(x, 'Shown here: New playlist'), 15000, 700) ?? dump() ?? [];
  step('2-new-playlist');
  check('it says how, in the same words as the web', u.some((y) => label(y) === 'Name it in New playlist and press Create, then tick songs in any list to add them.'));
  const np = u.find((y) => label(y) === 'New playlist' && /Button|View/.test(y.cls)) ?? u.find((y) => label(y) === 'New playlist');
  check('Playlists is open with New playlist on it', !!np);
  check('the label by the lit button says New playlist', u.filter((y) => label(y) === 'New playlist').length >= 2, String(u.filter((y) => label(y) === 'New playlist').length));
  // the light is on the button: its spoken spot sits over the New playlist pill (within a few pixels)
  { const lit = u.find((y) => label(y) === 'Shown here: New playlist'), pill = u.find((y) => label(y) === 'New playlist' && y.cy < 1500 && y.w > 150);
    check('the light sits on New playlist', !!lit && !!pill && Math.abs(lit.cx - pill.cx) < 12 && Math.abs(lit.cy - pill.cy) < 12, JSON.stringify({ lit: lit && [lit.cx, lit.cy], pill: pill && [pill.cx, pill.cy] })); }
  // 4. the sleep timer: Do it sets it
  check('asked a third time', await ask('set a sleep timer')); await sleep(2500);
  check('Do it is there', await tapWord(/^Do it$/)); await sleep(1500);
  check('Done: the music stops in 30 minutes.', texts().includes('Done: the music stops in 30 minutes.'));
  step('3-sleep');
  // 5. closing it takes the light away
  check('it closes', await tapWord(/^Close the DJ helper$/)); await sleep(1500);
  check('closed: nothing of it stays', !texts().some((t) => /^(Ask the DJ how|Close the DJ helper)/.test(t)));
  // 6. the lit button pressed: the light and the question box go, they lay over what it opened (23 Dec, 3z5)
  const away = () => { const t = texts(); return !t.some((x) => /^Shown here:/.test(x)) && !t.includes('Close the DJ helper'); };
  check('asked for a playlist again', await ask('how do I make a playlist')); await sleep(3500);
  { const lit = (await waitUi((x) => has(x, 'Shown here: New playlist'), 15000, 700) ?? []).find((y) => label(y) === 'Shown here: New playlist'); if (lit) tapAt(lit.cx, lit.cy); await sleep(1500); check('the lit button pressed: the light and the box are gone', !!lit && away(), texts().slice(0, 12).join(' | ')); }
  key('KEYCODE_BACK'); await sleep(800);

  // 1o9 (owner, 15 Dec: "…"): a library song's menu has Make a version, and it opens the styles FLACie Web offers
  key('KEYCODE_BACK'); await sleep(1000);
  { let v = dump() ?? []; const lib = v.find((x) => label(x).toLowerCase() === 'library' && x.cy >= 1900); if (lib) { tapNode(lib); await sleep(2000); }
    let songs = null;
    for (let i = 0; i < 6 && !songs; i++) { v = dump() ?? []; songs = v.find((x) => /^Songs(,|$)/.test(label(x)) && x.cy > 300 && x.cy < 1800); if (!songs) { sh('input swipe 540 1500 540 800 400'); await sleep(900); } }
    if (songs) { tapNode(songs); await sleep(2500); }
    v = dump() ?? []; const more = v.find((x) => /^More/.test(x.desc || '') && x.cy > 700 && x.cy < 1800); if (more) { tapNode(more); await sleep(2000); }
    // 4d7 (23 Dec): the menu is short, the rest is behind More for this song, and the phone's Back goes one step, not all the way out
    const opened = async () => { const w = texts(); return { w, has: (re) => w.some((y) => re.test(y)) }; };
    let m = await opened(); step('4-song-menu');
    check('4d7: the short menu has its seven rows and More', [/^Play next$/, /^Add to queue$/, /^Liked?$/, /^Add to playlist$/, /^Go to artist$/, /^Go to album$/, /^Share$/, /^More for this song$/].every((re) => m.has(re)), m.w.slice(0, 20).join(' | '));
    check('4d7: the rarer ones are not in it', !m.has(/^Song info$|^Make a version|^Not for me/));
    check('4d7: More opens', await tapWord(/^More for this song$/)); await sleep(1500); m = await opened(); step('4-song-menu-more');
    check('4d7: the rest is there', [/^Start a radio/, /^Rate$/, /^Not for me$/, /^Song info$/].every((re) => m.has(re)), m.w.slice(0, 24).join(' | '));
    { const s4 = (dump() ?? []).find((y) => y.desc === '4 stars'); check('4d7: the stars are in the row', !!s4); if (s4) { tapNode(s4); await sleep(700); } }
    check('4d7: Song info opens', await tapWord(/^Song info$/)); await sleep(1500); step('4-song-menu-info'); m = await opened(); check('4d7: Song info has the values, not only their names', m.has(/^Length$/) && m.has(/^\d+:\d\d$/), m.w.slice(0, 14).join(' | '));
    key('KEYCODE_BACK'); await sleep(1500); m = await opened(); check('4d7: Back returns to More', m.has(/^Start a radio/), m.w.slice(0, 12).join(' | '));
    key('KEYCODE_BACK'); await sleep(1500); m = await opened(); check('4d7: Back again returns to the short menu', m.has(/^More for this song$/) && m.has(/^Play next$/), m.w.slice(0, 12).join(' | '));
    await tapWord(/^More for this song$/); await sleep(1500);
    // Fix the match looks something up first: Back while it does, or after, is still one step (23 Dec)
    if (m && await tapWord(/^Fix the match$/)) { await sleep(2500); step('4-song-menu-match'); key('KEYCODE_BACK'); await sleep(1500); m = await opened(); check('4d7: Back from Fix the match returns to More', m.has(/^Start a radio/), m.w.slice(0, 12).join(' | ')); }
    let mk = null;
    for (let i = 0; i < 5 && !mk; i++) { v = dump() ?? []; mk = v.find((x) => /^Make a version/.test(label(x))); if (!mk) { sh('input swipe 540 1900 540 900 400'); await sleep(900); } }
    check('1o9: a song\'s menu has Make a version', !!mk);
    if (mk) { tapNode(mk); await sleep(3500); }
    v = dump() ?? []; step('4-make-a-version');
    check('1o9: it opens the styles (Bass boosted, Sped up ...)', v.some((x) => /^Bass boosted/.test(label(x))) && v.some((x) => /^Sped up/.test(label(x))), v.map(label).filter(Boolean).slice(0, 14).join(' | ')); }
  // 3z5: a song that just started, its words never opened: where is the lyrics timing? In More, and it is there
  key('KEYCODE_BACK'); await sleep(1200); key('KEYCODE_BACK'); await sleep(1200);
  { let v = dump() ?? []; if (!v.some((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1800)) { const lib = v.find((x) => label(x).toLowerCase() === 'library' && x.cy >= 1900); if (lib) { tapNode(lib); await sleep(2000); }
      for (let i = 0; i < 6; i++) { v = dump() ?? []; const n = v.find((x) => /^Songs(,|$)/.test(label(x)) && x.cy > 300 && x.cy < 1800); if (n) { tapNode(n); await sleep(2500); break; } sh('input swipe 540 1500 540 800 400'); await sleep(900); } v = dump() ?? []; }
    // (a song whose words have times: the library here had no words, and once that is known More rightly has no such row, 25 Dec)
    await fetch(`${MOCK}/__lyrics?on=1`);
    const song = v.find((x) => /^Song \d+$/.test(label(x)) && x.cy > 500 && x.cy < 1800); if (song) { tapNode(song); await sleep(5000); }
    check('3z5: a song plays', hear().playing); check('3z5: asked where the lyrics timing is', await ask('where is the lyrics timing')); await sleep(4000); step('5-lyrics-timing');
    const u2 = dump() ?? [], lit = u2.find((y) => label(y) === 'Shown here: More: Lyrics timing');
    check('3z5: the DJ says it, More is lit', !!lit && u2.some((y) => /^Lyrics timing is in Now Playing's More/.test(label(y))), u2.map(label).filter(Boolean).slice(0, 20).join(' | '));
    if (lit) { tapAt(lit.cx, lit.cy); await sleep(2000); const o = (dump() ?? []).find((y) => /^Player options/.test(label(y))); if (o) { tapNode(o); await sleep(1500); } } step('6-lyrics-timing-more');
    // (a playing song keeps the screen reader from its tree now and then: read again until it has something, 27 Dec)
    let row = []; for (let i = 0; i < 6 && !(row = texts()).includes('Lyrics timing'); i++) await sleep(1200);
    check('3z5: the menu has Lyrics timing, nothing over it', row.includes('Lyrics timing') && away(), row.slice(0, 25).join(' | ') || 'nothing could be read'); }
  // the shortest screens have no row of buttons: More is beside the heart, and it is lit there (FLACie closed while the size changes: GitHub's emulator stops otherwise)
  const usual = () => { sh('wm size reset; wm density reset', { quiet: true }); }; process.on('exit', usual);
  sh(`am force-stop ${PKG}`); sh('wm size 720x1000'); sh('wm density 320'); await sleep(4000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000);
  { check('3z5: 360 x 500 dp, asked where the lyrics timing is', await ask('where is the lyrics timing'), texts().slice(0, 20).join(' | ')); await sleep(4000); step('7-short');
    const v = dump() ?? [], lit = v.find((y) => label(y) === 'Shown here: More: Lyrics timing'), more = v.find((y) => label(y) === 'More options'), heart = v.find((y) => /liked songs$/.test(label(y)));   // (the light's own node lies over More, which is then not in the tree; what the box covers is taken off its height, 25 Dec)
    check('3z5: 360 x 500 dp, More beside the heart is lit', !!lit && (!more || (Math.abs(lit.cx - more.cx) < 12 && Math.abs(lit.cy - more.cy) < 12)) && lit.h >= 80 && !!heart && Math.abs(lit.cy - heart.cy) < 12 && lit.cx > heart.cx, v.map(label).filter(Boolean).slice(0, 25).join(' | ')); }
  sh(`am force-stop ${PKG}`); usual();
  const failed = results.filter((x) => !x).length; console.log(`dj-helper: ${results.length - failed} passed, ${failed} failed`);
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
