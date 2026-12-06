// Screenshots of the 6 Dec phone changes on the emulator (owner's list): Home's dial (Quick picks, the switch to Your playlists, a sideways swipe),
// a playlist page (cover colours, the labelled buttons, Download's options), Now Playing on repeat one (the On repeat line), and search.
// Started by run-android.ps1 -Driver overnight-shots.mjs (which boots the emulator and installs the APK). Each step is a check in the JSON.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, shot } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8298));
const OUT = arg('out', path.join(here, 'overnight-shots.json'));
const SHOTS = arg('shots', 'C:\\wt\\android-shots\\overnight');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, PHONE_BASE = `http://10.0.2.2:${PORT}`;
const AUTH = { 'X-Emby-Token': 'mock-token', 'content-type': 'application/json' };
const kids = [];
process.on('exit', () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } });
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass, detail: String(detail) }); console.error(`[night] ${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
const S = (n) => path.join(SHOTS, n + '.png');
const tapNav = (name) => { const ui = dump(); const n = ui && ui.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '120', '--wavsec', '90'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: AUTH })).json()).Items;
  const song = (i) => ({ p: `${PHONE_BASE}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
  const pl = (id, n, tracks) => ({ id, n, m: Date.now(), jf: null, tracks });
  const favorites = Array.from({ length: 6 }, (_, i) => ({ ...song(i + 20), w: Date.now() - i * 1000 }));
  const lists = [pl('night1', 'Late Night Drive', Array.from({ length: 14 }, (_, i) => song(i + 2))), pl('night2', 'Gym Mix', Array.from({ length: 9 }, (_, i) => song(i + 40))),
    pl('night3', 'Sunday', Array.from({ length: 7 }, (_, i) => song(i + 60))), pl('night4', 'Throwbacks', Array.from({ length: 11 }, (_, i) => song(i + 80)))];
  const profile = { v: 2, updated: Date.now(), services: {}, favorites, playlists: lists, welcomed: true };
  const seed = await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: AUTH, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });
  check('profile seeded with playlists', seed.ok, seed.status);

  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  tapNode(find(ui, 'Sign in with Jellyfin'));
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
  const field = ui?.find((n) => /EditText/.test(n.cls));
  for (let i = 0; i < 4; i++) {
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    typeText(PHONE_BASE); await sleep(1000);
    if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === PHONE_BASE)) break;
  }
  key('KEYCODE_BACK'); await sleep(800);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  tapNode(find(ui, 'Sign in with Quick Connect'));
  const gone = await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  check('signed in', !!gone);
  await sleep(20000);
  let got = dump() ?? [];
  if (has(got, 'Got it')) { tapNode(find(got, 'Got it')); await sleep(800); }

  // play a song so Home has Quick picks and a now playing
  tapNav('Library'); await sleep(1500);
  ui = await waitUi((n) => has(n, 'Playlists'), 10000, 800); if (ui) tapNode(find(ui, 'Playlists')); await sleep(1500);
  ui = await waitUi((n) => has(n, 'Late Night Drive'), 15000, 1000);
  check('playlists listed', !!ui);
  if (ui) { tapNode(find(ui, 'Late Night Drive')); await sleep(3000); }
  shot(S('10-playlist')); got = dump() ?? [];
  check('playlist page shows its buttons with words', ['Shuffle', 'Share', 'Edit', 'Download'].every((w) => got.some((n) => label(n) === w)), ['Shuffle', 'Share', 'Edit', 'Download'].filter((w) => !got.some((n) => label(n) === w)).join(',') || 'all four');
  const dlb = got.find((n) => n.desc === 'Download options');
  if (dlb) { tapNode(dlb); await sleep(1500); shot(S('11-download-options')); got = dump() ?? []; check('Download opens its options', has(got, 'Keep it on this phone') || has(got, 'Stop following it'), ''); key('KEYCODE_BACK'); await sleep(1000); }
  else check('Download opens its options', false, 'no Download options button');
  const play = (dump() ?? []).find((n) => n.desc === 'Play'); if (play) { tapNode(play); await sleep(4000); }
  check('playlist plays', !!play);
  // scroll down to the recommended songs
  sh('input swipe 540 1800 540 500 300'); await sleep(1500); sh('input swipe 540 1800 540 500 300'); await sleep(2500); shot(S('12-playlist-foot'));

  // Home's dial
  tapNav('Home'); await sleep(3500);
  sh('input swipe 540 1500 540 900 300'); await sleep(1500);
  shot(S('20-home-dial')); got = dump() ?? [];
  check('dial shows Quick picks', has(got, 'Quick picks'), '');
  const sw = got.find((n) => label(n) === 'Your playlists' || n.desc === 'Your playlists');
  if (sw) { tapNode(sw); await sleep(1500); shot(S('21-home-dial-playlists')); got = dump() ?? []; check('switch shows playlists on the ring', got.some((n) => /^Playlist |Late Night Drive|Gym Mix/.test(label(n))), ''); }
  else check('switch to Your playlists', false, 'no switch');
  // a sideways swipe across the ring
  const ring = got.find((n) => /^Play /.test(n.desc ?? ''));
  const y = ring ? ring.cy - 300 : 1200;
  sh(`input swipe 820 ${y} 260 ${y} 260`); await sleep(1800); shot(S('22-home-dial-swiped'));
  const before = ring?.desc; got = dump() ?? []; const after = got.find((n) => /^Play /.test(n.desc ?? ''))?.desc;
  check('a sideways swipe turns the ring', before && after && before !== after, `${before} -> ${after}`);
  // ten seconds still: it must not move on its own
  await sleep(10000); got = dump() ?? []; const still = got.find((n) => /^Play /.test(n.desc ?? ''))?.desc;
  check('the ring stays put on its own', still === after, `${after} -> ${still}`);

  // Now Playing on repeat one
  const mini = (dump() ?? []).find((n) => n.cy > 2020 && n.cy < 2170 && n.cx < 700 && /^Song \d+/.test(label(n)));
  if (mini) { tapNode(mini); await sleep(2500); }
  for (let i = 0; i < 3; i++) {
    got = dump() ?? [];
    if (got.some((n) => /On repeat/.test(n.desc ?? '') || label(n) === 'ON REPEAT')) break;
    const rep = got.find((n) => /repeat/i.test(n.desc ?? '')); if (!rep) break; tapNode(rep); await sleep(1500);
  }
  shot(S('30-np-repeat')); got = dump() ?? [];
  check('On repeat line on repeat one', got.some((n) => /On repeat/.test(n.desc ?? '') || label(n) === 'ON REPEAT'), '');
  key('KEYCODE_BACK'); await sleep(1500);

  // search
  tapNav('Search'); await sleep(1500);
  const box = (dump() ?? []).find((n) => /EditText/.test(n.cls)); if (box) { tapNode(box); await sleep(600); typeText('song'); await sleep(4000); }
  key('KEYCODE_BACK'); await sleep(800); shot(S('40-search'));
  const crash = sh('logcat -d -b crash', { quiet: true }) ?? '';
  check('no crash', !/FATAL EXCEPTION/.test(crash), crash.slice(0, 300));
}

try { await main(); }
catch (e) { check('ran to the end', false, e.message); }
finally {
  fs.writeFileSync(OUT, JSON.stringify({ checks }, null, 1));
  const failed = checks.filter((c) => !c.pass).length;
  console.log(`night: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(0);
}
