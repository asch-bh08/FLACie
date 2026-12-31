// Live radio's other places on the phone, pressed by a finger (25 Dec):
//   1d0 the notification of a live station has Next station and Save station: the one changes the station, the other keeps it under Your stations
//   1g9 a station that was played is found again: under Frequently played on Radio, first of Home's radio stations at the next start, and in Search by its name before the station list answers
//   node squad/test/check.mjs --walk "radio-places-android.mjs"      FLACie Web is .pub-dj (dotnet publish src/FLACie.Server)
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { Station, freePort } from './radio-lab.mjs';
import { drag, sh, sleep, setAdb, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, requireEmulator } from './adbui.mjs';
import { PKG, signIn, dismissGuide, dumpSure, tapNav } from './signin-android.mjs';
import { fitsEverywhere, SIZES } from './sizes.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SHOTS = arg('shots', '.'); setAdb(arg('adb', '')); requireEmulator();
const kids = []; process.on('exit', () => { for (const k of kids) try { k.kill('SIGKILL'); } catch { } });
const waitOk = async (url) => { for (let i = 0; i < 200; i++) { try { if ((await fetch(url)).ok) return; } catch { } await sleep(300); } throw new Error('did not start: ' + url); };
const PORT = await freePort(), WEB = await freePort(), MOCK = `http://127.0.0.1:${PORT}`, data = path.join(here, '.data-places');
kids.push(spawn(process.execPath, [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '45'], { stdio: 'ignore', windowsHide: true }));
await waitOk(`${MOCK}/System/Info/Public`); await requireMock(MOCK);
const home = /[-_]([A-Z]{2})\b/.exec(String(sh('getprop persist.sys.locale; getprop ro.product.locale', { quiet: true }) ?? ''))?.[1] ?? 'US';
const FM = 'Lab Drops FM', GOLD = 'Lab Drops Gold', station = new Station('ffmpeg', home, [FM, GOLD]); await station.open();
await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' },
  body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify({ services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } }) }, Client: 'ipodplayer' }) });
fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
kids.push(spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: 'ignore', env: { ...process.env, ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK,
  FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off', FLACIE_DOWNLOADS: 'off', FLACIE_HUM_URL: 'off', FLACIE_RADIO_DIRECTORY: `http://127.0.0.1:${station.port}` } }));
await waitOk(`http://127.0.0.1:${WEB}/healthz`);

let bad = 0, n = 0; const words = (u) => (u || []).map(label).filter(Boolean).slice(0, 30).join(' | ');
const check = (name, yes, info = '') => { n++; if (!yes) { bad++; shot(path.join(SHOTS, `failed-${n}.png`)); } console.log(`${yes ? 'PASS' : 'FAIL'} ${name}${info && !yes ? `  (${info})` : ''}`); return yes; };
const done = () => { console.log(`radio-places: ${n - bad} passed, ${bad} failed`); process.exit(bad ? 1 : 0); };
const on = () => mediaSession().description ?? '', plays = async (name) => { for (let i = 0; i < 80; i++) { const m = mediaSession(); if (m.state === 3 && (m.description ?? '').includes(name)) return true; await sleep(500); } return false; };
/** Search for the stations and give back the row of [name]. */
async function search(name) {
  for (let i = 0; i < 3; i++) {
    tapNav('Search'); await sleep(2500); const u = await dumpSure(), box = u.find((x) => /EditText/.test(x.cls)) ?? u.find((x) => /^Songs, albums/.test(label(x))); if (!box) continue;
    tapAt(box.cx, box.cy); await sleep(1000); key('KEYCODE_MOVE_END'); key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(14)); typeText('lab drops'); await sleep(1500); key('KEYCODE_BACK');
    const is = (x) => label(x).includes(name) && !/EditText/.test(x.cls) && x.cy > box.cy + 60, r = (await waitUi((v) => v.some(is), 25000, 1200))?.find(is); if (r) return r;
  }
  return null;
}
/** Android's shade pulled open, with the button [re] on FLACie's player. */
async function shade(re) {
  sh('cmd statusbar expand-notifications'); await sleep(2500);
  for (let i = 0; i < 4; i++) { const u = dump() ?? [], b = u.find((x) => re.test(label(x))); if (b) return b; if (i === 1) sh('cmd statusbar expand-settings'); await sleep(1500); }
  return null;
}
const shut = async () => { sh('cmd statusbar collapse'); await sleep(1500); };
/** Down the page to a node; back at the top first, unless [here]. Dragged step by step, as a finger does: with quick swipes one after another a live station
 *  under the finger once started (25 Dec, run 51733494845). What plays is looked at after each drag, so a scroll that starts something is seen ([scrolledInto]). */
let scrolledInto = '';
async function pull(y1, y2) { const was = on(); drag(540, y1, 540, y2, 8); await sleep(900); if (on() !== was && !scrolledInto) { scrolledInto = `${was} became ${on()}, dragged from ${y1} to ${y2}`; shot(path.join(SHOTS, 'scrolled-into.png')); } }
async function down(re, { most = 14, here = false, up = 4 } = {}) { if (!here) for (let i = 0; i < up; i++) await pull(700, 1700);
  for (let i = 0; i < most; i++) { const u = await dumpSure(), x = u.find((v) => re.test(label(v)) && v.cy < 1800); if (x) return { x, u }; await pull(1600, 900); } return null; }

if (!check('signed in', await signIn(`http://10.0.2.2:${PORT}`))) done();
await dismissGuide(); await sleep(12000);
const row = await search(FM); if (!check('Search finds the station', !!row, words(dump()))) done(); tapNode(row);
if (!check('it plays', await plays(FM), on())) done();

/** Home with Radio chosen over its half circle (4v0: the stations stand there since 29 Dec, no longer in a row further down): the rows under it, from the top. */
async function homeRadio() {
  tapNav('Home'); await sleep(2500);
  const chip = await down(/^Radio$/); if (!chip) return { radio: null, cards: [] };
  tapNode(chip.x); await sleep(3000);
  // the half circle, then its list: the heading is a text ("Radio stations" is said by the Radio button above it too, which was taken for it: 31 Dec), pulled up until its first rows are in sight
  const circle = new Set(); let u = [], h = null;
  for (let i = 0; i < 6; i++) {
    u = await dumpSure(); for (const x of u) if (/^Station /.test(x.desc || '')) circle.add(x.desc);
    h = u.find((x) => x.text === 'Radio stations' && !x.desc); if (h && h.cy < 1100) break;
    await pull(1500, 1000); await sleep(800);
  }
  if (!h) return { radio: null, cards: [], circle: [...circle] };
  return { radio: h, circle: [...circle], cards: u.filter((x) => /^Play /.test(x.desc || '') && x.cy > h.cy).sort((p, q) => p.cy - q.cy) };
}
const first = (cards, name) => !!cards[0] && (cards[0].desc || '').includes(name), named = (cards) => cards.map((x) => x.desc).join(' | ');

// ---- 1g9: a station only played (nothing saved yet) is first in Home's radio row ----
key('KEYCODE_BACK'); await sleep(1200);
// (it came in while Home had its order already, so it stands after the others: in the half circle, not always among the few rows of the list)
const played = await homeRadio(); check('a played station stands among Home\'s radio stations', [...(played.circle ?? []), ...played.cards.map((x) => x.desc)].some((x) => x.includes(FM)), [...(played.circle ?? []), named(played.cards)].join(' | ') || words(dump())); shot(path.join(SHOTS, 'home-row-played.png'));

// ---- 1d0: the notification ----
let b = await shade(/^Next station$/); check('the notification has Next station', !!b, words(dump())); shot(path.join(SHOTS, 'shade.png'));
if (b) { tapNode(b); check('Next station changes the station', await plays(GOLD), on()); }
b = await shade(/^Save station$/); check('the notification has Save station', !!b, words(dump()));
if (b) { const kept = on(); tapNode(b); await sleep(2500); check('and then says Station saved', !!await shade(/^Station saved$/), words(dump())); check('saving leaves the station playing', mediaSession().state === 3 && on() === kept, on()); }
await shut();

// ---- 1g9: where a played station is found again ----
// (the order stays as it was while one plays, so a pressed row does not jump: the saved one leads from the next start on)
sh(`am force-stop ${PKG}`); await sleep(1500); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000);
const { radio, cards } = await homeRadio(); check("Home's radio stations", !!radio, words(dump()));
if (radio) {
  check('the saved station stands first, the played one after it', first(cards, GOLD) && first(cards.slice(1), FM), named(cards)); shot(path.join(SHOTS, 'home-row.png'));
  const all = (await down(/^The Radio page$/))?.x; if (all) { tapNode(all); await sleep(3500); }
}
const yours = await down(/^Your stations$/); check('Radio: Your stations, with the one saved from the notification', !!yours && !!(await down(new RegExp(`^${GOLD}`), { here: true, most: 3 })), words(dump()));
check('scrolling Home and Radio starts no station by itself', !scrolledInto, scrolledInto);
const freq = await down(/^Frequently played$/); check('Radio: Frequently played', !!freq, words(dump()));
if (freq) { drag(540, 1500, 540, 1100); await sleep(1200); const u = await dumpSure(), h = u.find((x) => label(x) === 'Frequently played'), end = u.find((x) => /^(Local radio|Popular)/.test(label(x)) && x.cy > (h?.cy ?? 0));
  const in_ = (name) => u.some((x) => label(x).includes(name) && x.cy > (h?.cy ?? 0) && x.cy < (end?.cy ?? 9999)); check('both stations that were played are in it', in_(FM) && in_(GOLD), words(u)); shot(path.join(SHOTS, 'frequent.png')); }
// 4i4: the dial at the top took nothing away: everything the page had is under it (Local radio only where the station list names regions: the one here does not)
for (const [name, re] of [['Popular', /^Popular/], ['Mixes for you', /^Mixes for you$/], ['Browse all', /^Browse all$/]]) check(`Radio: ${name}`, !!await down(re, { here: true, most: 14 }), words(dump()));
check('Radio: Find a station or make a mix', !!await down(/^Find a station or make a mix$/, { most: 3, up: 16 }), words(dump()));

// the station list is gone: Search still knows the stations that were played
key('KEYCODE_BACK'); await sleep(1000); station.names = []; const again = await search(FM); check('Search finds a played station by its name when the list has it no more', !!again, words(dump()));
if (again) { tapNode(again); check('and it plays', await plays(FM), on()); }

// ---- the smallest phone, big text, unfolded: Home's row and Radio's Frequently played. Last, so a size change disturbs nothing above ----
// (the shade was found open over every size at GitHub, 26 Dec: who pulled it is not known, so it is shut before each look)
const top = async (n) => { await shut(); const [, w, h] = SIZES.find((s) => s[0] === n); for (let i = 0; i < 5; i++) { drag(w / 2, h * .35, w / 2, h * .8, 4); await sleep(400); } };
key('KEYCODE_BACK'); await sleep(1200); await homeRadio();
await fitsEverywhere({ name: 'home-radio-row', there: new RegExp(`^Play ${GOLD}`), check, shots: SHOTS, before: top, most: 16 });
const head = (await down(/^The Radio page$/))?.x; if (head) { tapNode(head); await sleep(3500); }
await fitsEverywhere({ name: 'radio-frequently-played', there: /^Frequently played$/, check, shots: SHOTS, before: top, most: 16 });
done();
