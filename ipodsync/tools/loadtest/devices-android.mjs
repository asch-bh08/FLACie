// Devices on the phone, end to end on the emulator (owner, 25 Nov: "…"): a mock Jellyfin whose shared profile names a local FLACie Web, the APK signed in with Quick Connect, a song played (the phone reports where it
// is to /api/where), a second device's earlier moment added, then Devices opened, pictured, and that moment carried on here.
// Started by run-android.ps1 -Driver devices-android.mjs (boots the emulator, installs the APK; its own mock takes --port, so this one uses the next port).
// Needs FLACie Web published to .pub-dj first (phone-all.sh does it): dotnet publish ../../src/FLACie.Server -c Release -o .pub-dj
//   node devices-android.mjs --port 8297 --shots <dir>
//   --pictures: no checks, only pictures of the page in every state and size (4e2, fresh eyes; also run on the old page, for the before)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { signIn } from './signin-ui.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5392 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
const SHOTS = arg('shots', path.join(here, '..', '..', '..', 'docs', 'screens-devices-2026-11-25'));
setAdb(arg('adb', ''));
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
const normal = () => sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true });
process.on('exit', () => { stopAll(); try { normal(); } catch { } });
const log = (...a) => console.error('[devices]', ...a);
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass }); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
const S = (n) => path.join(SHOTS, n + '.png');

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }
const labels = () => (dump() ?? []).map(label).filter(Boolean);
const tapLabel = async (re, minY = 0) => { const n = (dump() ?? []).find((x) => re.test(label(x)) && x.cy > minY); if (n) { tapNode(n); await sleep(2000); return true; } return false; };

/** What opening and scrolling the page costs the app, in processor time: an emulator draws in software, so its frames say nothing, the app's own work does. Compare two builds on one kind of machine (4e2). */
async function cost() {
  const cpu = () => { const pid = sh(`pidof ${PKG}`, { quiet: true }).trim().split(' ')[0], t = sh(`cat /proc/${pid}/stat`, { quiet: true }).split(') ').pop().split(' '); return (Number(t[11]) + Number(t[12])) * 10; };
  if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); }
  const u = dump(), home = find(u, /^Home$/, { minY: 1900, last: true }), dev = find(u, /^Devices$/, { minY: 1900, last: true }); if (!home || !dev) return null;
  const opens = [], scrolls = [];
  for (let i = 0; i < 7; i++) { tapNode(home); await sleep(3000); const a = cpu(); tapNode(dev); await sleep(2500); opens.push(cpu() - a); }
  for (let i = 0; i < 7; i++) { const a = cpu(); sh('input swipe 540 1700 540 700 250'); await sleep(900); sh('input swipe 540 700 540 1700 250'); await sleep(900); scrolls.push(cpu() - a); }
  const mid = (l) => [...l].sort((x, y) => x - y)[l.length >> 1]; return `opening ${mid(opens)} ms (${opens.join(' ')}), a scroll down and up ${mid(scrolls)} ms (${scrolls.join(' ')})`;
}

/** The page in every state and size, to be looked at; no checks, so it also walks the page as it was before (4e2, 23 Dec). */
async function pictures(web) {
  const post = (b) => fetch(`${WEBURL}/api/where`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ kind: 'Phone', durationMs: 180_000, paused: true, context: 'Road trip', ...b }) });
  const songs = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=8`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
  const moment = (i) => ({ title: songs[i].Name, artist: songs[i].Artists?.[0] ?? '', itemId: songs[i].Id, queue: songs.map((x) => x.Id), index: i });
  const size = () => { const m = /Override size: (\d+)x(\d+)/.exec(sh('wm size', { quiet: true })) ?? /(\d+)x(\d+)/.exec(sh('wm size', { quiet: true })); return [Number(m[1]), Number(m[2])]; };
  // the tab, not the search box or a card of the same name: the box brought up the keyboard, which then lay over every picture (24 Dec)
  const tab = async (re) => { if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }))) { key('KEYCODE_BACK'); await sleep(1200); } const n = (dump() ?? []).filter((x) => re.test(label(x))).sort((a, b) => b.cy - a.cy)[0]; if (!n) return false; tapNode(n); await sleep(2000); return true; };
  const open = async () => { await tab(/^Home$/); const there = await tab(/^Devices$/); await sleep(5000); check('the Devices tab opens', there, there ? '' : labels().slice(0, 20).join(' | ')); };
  const page = async (name, side = false) => {
    await open();
    const [a, b] = size(), [W, H] = side ? [b, a] : [a, b];
    shot(S(`${name}-1`));
    for (let i = 2; i <= 4; i++) { sh(`input swipe ${W / 2 | 0} ${H * .66 | 0} ${W / 2 | 0} ${H * .24 | 0} 900`); await sleep(1800); shot(S(`${name}-${i}`)); }
  };

  await open(); shot(S('only-this-idle'));
  await tab(/^Home$/); await tab(/^Search$/); await tapLabel(/^Songs$/);
  const row = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 2000)[1];
  if (row) tapAt(500, row.cy);
  for (let i = 0; i < 40; i++) { if (mediaSession().state === 3) break; await sleep(500); }
  check('a song plays', mediaSession().state === 3, labels().slice(0, 20).join(' | '));
  await sleep(12000);
  await open(); shot(S('this-plays'));
  key('KEYCODE_MEDIA_PAUSE'); await sleep(2000);
  await page('only-this');
  await post({ deviceId: 'laptop-3', device: 'Laptop', kind: 'Computer', positionMs: 42_000, ...moment(4) });
  await post({ deviceId: 'tablet-9', device: 'Galaxy Tab', positionMs: 65_000, ...moment(6) });
  await fetch(`${MOCK}/__session?play=song&at=65`);
  await sleep(12000);
  await page('several');
  await open(); if (await tapLabel(/^Chrome/, 900)) { await sleep(2000); shot(S('other-plays-on-top')); }
  await open(); if (await tapLabel(/^Galaxy Tab/, 900)) { await sleep(2000); shot(S('off-on-top')); }
  await post({ deviceId: 'tablet-long', device: 'The tablet that lies on the kitchen table beside the radio', positionMs: 30_000, ...moment(2), title: 'A song whose name goes on for so long that no phone can show all of it on one line' });
  await sleep(12000);
  for (const [name, wm, dpi, font, turn] of [['normal', '', 0, 1, 0], ['small', '720x1280', 360, 1, 0], ['text13', '', 0, 1.3, 0], ['side', '', 0, 1, 1], ['tablet', '1600x2560', 320, 1, 0], ['wide', '2560x1600', 320, 1, 0]]) {
    normal(); sh(`settings put system accelerometer_rotation 0; settings put system user_rotation ${turn}; settings put system font_scale ${font}`, { quiet: true });
    if (wm) sh(`wm size ${wm}; wm density ${dpi}`, { quiet: true });
    await sleep(5000);
    await page(name, turn === 1);
    if (name === 'normal' || name === 'small') { await open(); if (await tapLabel(/^The tablet that lies/, 300)) { await sleep(2000); shot(S(`${name}-long-on-top`)); } }
  }
  sh('settings put system user_rotation 0', { quiet: true }); normal();
  web.kill('SIGKILL');
}

/** Very long names on every size (a small phone, big text, a tablet), then FLACie Web gone while the page is opened again (4e2). */
async function hardCases(web, item, q, pick) {
  const long = 'The longest device name anybody ever gave to the tablet that lies on the kitchen table beside the radio at home'.slice(0, 60).trim(), song = 'A song whose name goes on for so long that no phone in the world can show all of it on one single line of text';
  const r = await fetch(`${WEBURL}/api/where`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ deviceId: 'tablet-long', device: long, kind: 'Phone', title: song, artist: item?.Artists?.[0] ?? '', itemId: q[pick], positionMs: 30_000, durationMs: 180_000, paused: true, queue: q, index: pick, context: 'Road trip' }) });
  check('a device with a very long name is kept', r.ok, `HTTP ${r.status}`);
  if (mediaSession().state === 3) { key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); }   // (a still page: uiautomator needs one)
  for (const [name, size, dpi, font] of [['small', '720x1280', 360, 1], ['big-text', '1080x2340', 480, 1.3], ['tablet', '1600x2560', 320, 1]]) {
    sh(`wm size ${size}; wm density ${dpi}; settings put system font_scale ${font}`, { quiet: true }); await sleep(4000);
    const [W, H] = size.split('x').map(Number), dp = (px) => px * 160 / dpi, bad = new Set(), all = new Set();
    const nav = (dump() ?? []).filter((n) => /^Devices$/.test(label(n))).sort((a, b) => b.cy - a.cy)[0]; if (nav) { tapNode(nav); await sleep(3000); }
    for (let i = 0; i < 9; i++) sh(`input swipe ${W / 2} ${H * .35 | 0} ${W / 2} ${H * .75 | 0} 120`);
    await sleep(1500); shot(S(`android-devices-${name}`));
    // from above the playing bar: on the small phone the bar begins where the swipe did, so it was the bar that moved and the page stayed at its top (23 Dec)
    const barTop = Math.min(H, ...(dump() ?? []).filter((n) => /Open Now Playing/.test(label(n))).map((n) => n.y1)), low = Math.min(H * .7, barTop - 24) | 0, high = Math.max(H * .2, low - H * .3) | 0;
    let blind = 0, looks = 0, still = 0, before = '';   // looks that came back empty; looks in all; how often the page no longer moved
    // until the page no longer moves: nine swipes ended above Jam and Car mode once the small phone's list had grown (25 Dec)
    while (looks < 30 && still < 2) {
      const u = dump() ?? [], lists = u.filter((n) => n.scrollable); looks++;
      if (!u.length) blind++;
      else { const now = u.map((n) => `${label(n)}@${n.y1}`).join('|'); still = now === before ? still + 1 : 0; before = now; }
      for (const n of u) {
        const what = label(n).slice(0, 40); if (what) all.add(label(n)); if (!what || !n.clickable || n.w <= 0 || n.h <= 0) continue;
        const cut = lists.some((l) => l !== n && (Math.abs(n.y1 - l.y1) <= 2 || Math.abs(n.y2 - l.y2) <= 2 || Math.abs(n.x1 - l.x1) <= 2 || Math.abs(n.x2 - l.x2) <= 2)) || n.x2 >= W - 1 || n.y2 >= H * .8;   // half scrolled out: as small as the cut
        if (!cut && (dp(n.w) < 39.5 || dp(n.h) < 35.5)) bad.add(`"${what}" ${Math.round(dp(n.w))}x${Math.round(dp(n.h))} dp`);
      }
      sh(`input swipe ${W / 2} ${low} ${W / 2} ${high} 400`); await sleep(1200);
    }
    const said = [...all].join(' | ');
    const gone = [['This phone', /This phone/.test(said)], ['the long device name', said.includes(long)], ['the long song name', said.includes(song)], ['Where you were', /Where you were/i.test(said)], ['Jam', /Everyone hears the same song/.test(said)], ['Car mode', /Big buttons for the road/.test(said)]].filter((x) => !x[1]).map((x) => x[0]);
    check(`${name}: every part of the page is there with very long names`, !gone.length, gone.length ? `missing: ${gone.join(', ')}; swiped ${low} to ${high} of ${H}, ${blind} of ${looks} looks empty; seen: ${said.slice(0, 700)}` : '');
    check(`${name}: no button is squeezed`, bad.size === 0, [...bad].slice(0, 6).join(', '));
  }
  normal(); await sleep(4000);
  web.kill('SIGKILL'); await tapLabel(/^Home$/, 1500); await tapLabel(/^Devices$/, 1500);
  for (let i = 0, ok = false; i < 14; i++) {
    const u = dump() ?? []; ok = u.some((n) => /Can't reach FLACie Web/.test(label(n)));
    if (ok || i === 13) { check('FLACie Web gone: the page opens and says so', ok, u.map(label).filter(Boolean).slice(0, 30).join(' | ')); break; }
    sh('input swipe 540 1700 540 900 400'); await sleep(2500);
  }
  shot(S('android-devices-web-gone'));
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  // 1. the mock Jellyfin, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '180', ...(process.argv.includes('--pictures') ? ['--covers'] : [])], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { ...(process.argv.includes('--pictures') && { v: 2, updated: Date.now(), favorites: [], playlists: [], adminGuided: true, welcomed: true }), services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };   // (pictures: never the welcome or the setup guide, 4c0)
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. FLACie Web, its own data folder
  const data = path.join(here, `.data-devices${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }

  // 3. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  await signIn(`http://10.0.2.2:${PORT}`);   // (typed by hand here before, a half typed address went on and the walk never got in: 23 Dec)
  await sleep(15000);   // the library and the account sync (FLACie Web's address)
  if (process.argv.includes('--pictures')) { await pictures(web); stopAll(); process.exit(checks.every((c) => c.pass) ? 0 : 1); }
  // no other device has ever been here: the page says so instead of an empty list (4e2, part 5)
  await tapLabel(/^Devices$/); const alone = await waitUi((n) => n.some((x) => /Only this phone so far/.test(label(x))), 25000, 1500);
  check('only this phone: the page says so', !!alone?.some((x) => /Only this phone so far/.test(label(x))), labels().slice(0, 20).join(' | ')); shot(S('android-devices-only-this'));
  await tapLabel(/^Home$/, 1500);
  // nothing plays anywhere yet, and a laptop left off an hour ago: the top offers that song (4e2)
  const first = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=5`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items?.[4];
  if (first) {
    await fetch(`${WEBURL}/api/where`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ deviceId: 'laptop-3', device: 'Laptop', kind: 'Computer', title: first.Name, artist: first.Artists?.[0] ?? '', itemId: first.Id, positionMs: 42_000, durationMs: 180_000, paused: true, queue: [first.Id], index: 0, context: null }) });
    await tapLabel(/^Devices$/); const offer = await waitUi((n) => n.some((x) => label(x).includes(`Carry on with ${first.Name}`)), 25000, 1500);
    check('nothing plays: the top offers the newest moment', !!offer?.some((x) => label(x).includes(`Carry on with ${first.Name}`)), labels().slice(0, 20).join(' | ')); shot(S('android-devices-nothing-plays'));
  } else check('the mock has songs to leave off in', false);
  const nav = (dump() ?? []).length && find(dump(), 'Search', { minY: 2000 }); if (nav) tapNode(nav); await sleep(2000);
  await tapLabel(/^Songs$/);
  const row = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 2000)[1];
  if (row) tapAt(500, row.cy);
  for (let i = 0; i < 40; i++) { if (mediaSession().state === 3) break; await sleep(500); }
  const playing = mediaSession().description;
  log('playing:', playing);
  await sleep(12000);   // the phone tells FLACie Web where it is within a few seconds

  // 4. what reached the server: the phone's own state; then a tablet's earlier moment, on a different song
  const where = await (await fetch(`${WEBURL}/api/where`, { headers: TOKEN })).json();
  const mine = where.devices?.[0];
  check('the phone told FLACie Web where it is', mine && mine.states?.length > 0, JSON.stringify(mine?.states?.[0] ?? {}).slice(0, 200));
  const one = mine ? await (await fetch(`${WEBURL}/api/where/${mine.states[0].id}`, { headers: TOKEN })).json() : null;
  const q = one?.queue ?? [];
  const pick = Math.min(q.length - 1, (one?.index ?? 0) + 3);
  const pickId = q[pick];
  const item = pickId ? await (await fetch(`${MOCK}/Users/u1/Items/${pickId}`, { headers: { 'X-Emby-Token': 'mock-token' } })).json() : null;
  const r = await fetch(`${WEBURL}/api/where`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ deviceId: 'tablet-9', device: 'Galaxy Tab', kind: 'Phone', title: item?.Name ?? 'Song', artist: item?.Artists?.[0] ?? '',
    itemId: pickId, positionMs: 65_000, durationMs: 180_000, paused: false, queue: q, index: pick, context: 'Road trip' }) });
  log('tablet moment:', r.status, item?.Name);

  // 5. Devices: from Now Playing (its Devices button, else the More menu)
  // Devices is a tab at the foot
  if (!await tapLabel(/^Devices$/)) { await tapLabel(/^More$/); await tapLabel(/^Devices$/); }
  await sleep(4000);
  check('Devices opens with the new design', has(dump(), 'Your devices') || labels().some((l) => /Your/.test(l) && /devices/.test(l)), labels().slice(0, 20).join(' | '));
  shot(S('android-devices-top'));
  // one big device on top (4d0): this phone plays, the tablet is in the list; a tap puts it on top with where it left off, and back
  check('this phone stands on top and is in the list', labels().filter((l) => /^This phone/.test(l)).length >= 1, labels().slice(0, 30).join(' | '));
  if (await tapLabel(/^Galaxy Tab/, 900)) { check('a tap puts the tablet on top: Carry on here', has(dump(), 'Carry on here')); shot(S('android-devices-tablet')); await tapLabel(/^This phone/, 900); }
  sh('input swipe 540 1700 540 500 500'); await sleep(1500);
  shot(S('android-devices-middle'));
  sh('input swipe 540 1700 540 500 500'); await sleep(1500);
  shot(S('android-devices-where'));
  const seen = labels();
  check('Where you were lists the tablet and this phone', seen.some((l) => /Galaxy Tab/.test(l)) && seen.some((l) => /this one/.test(l)), seen.slice(0, 40).join(' | '));
  check('a moment says how long ago and where in the song', seen.some((l) => /at 1:05 in Road trip/.test(l)));

  // 6. carry on from the tablet's moment: the phone plays that song
  const btns = (dump() ?? []).filter((n) => (n.desc ?? '').startsWith(`Carry on from ${item?.Name}, Galaxy Tab`));
  if (btns[0]) tapNode(btns[0]);
  for (let i = 0; i < 30; i++) { if ((mediaSession().description ?? '').includes(item?.Name ?? '@@')) break; await sleep(500); }
  check('Carry on plays the tablet\'s song here', (mediaSession().description ?? '').includes(item?.Name ?? '@@'), mediaSession().description);
  await sleep(1500);
  shot(S('android-devices-carried-on'));

  const spent = await cost().catch((e) => e.message);
  await hardCases(web, item, q, pick);

  stopAll();
  const failed = checks.filter((c) => !c.pass).length;
  console.log(`::notice title=processor time::${spent}`);   // GitHub shows it on the run's own page
  console.log(`devices: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
