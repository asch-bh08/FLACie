// Home's half circle and the DJ button on the emulator (3r4, 3s7, 3s6, 22 Dec; Infinity.kt, DjHelperUi.kt). The mock's account has played 30 songs
// (mock.mjs --played 30), so Quick picks have a history, and its profile holds five playlists. Then:
//   a sideways drag slides the covers round and the pick follows, the page does not scroll; dragged, held, let go: it stays; a flick settles;
//   a tap on a cover brings it to the top; the switch swaps Playlists and Quick picks; an up-and-down move is the page's; one tap plays;
//   the DJ button goes quiet, a hold opens its options, it moves, hides, comes back with Undo.
// Started by run-android.ps1 -Driver dial-android.mjs (which boots the emulator and installs the APK). Prints PASS/FAIL lines and a total; shots in --shots.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, label, tapNode, shot, drag } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { PKG, launch, seedProfile, signIn, dumpSure, tapNav, dismissGuide } from './signin-android.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/dial');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--played', '30', '--covers'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { sh('wm size reset', { quiet: true }); const f = results.filter((r) => !r[1]).length; console.log(`dial: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const S = (n) => path.join(SHOTS, n + '.png');

// five playlists in the account's profile (songs 40-99), so the dial's other set has something
const items = (await (await fetch(`${MOCK}/Users/u1/Items?IncludeItemTypes=Audio&Recursive=true&Limit=200`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).Items;
const song = (i) => ({ p: `${DEVICE_MOCK}/Audio/${items[i].Id}/stream?static=true`, t: items[i].Name, a: items[i].Artists?.[0] ?? items[i].AlbumArtist });
const names = ['Morning run', 'Late night', 'Sunday', 'Road trip', 'Focus'];
await seedProfile(MOCK, { v: 2, updated: Date.now(), services: {}, favorites: [],
  playlists: names.map((n, k) => ({ id: 'dial' + k, n, m: Date.now(), jf: null, tracks: Array.from({ length: 12 }, (_, i) => song(40 + k * 12 + i)) })) });

requireEmulator(); await requireMock(MOCK);
check('signed in', await signIn(DEVICE_MOCK));

// ---- the half circle on Home ----
const midOf = (v) => v.find((x) => /^(Play|Pause) /.test(x.desc || '') && x.w > 200 && x.cy > 200 && x.cy < 1900);
const ringOf = (v, mid) => v.filter((x) => x.clickable && /, /.test(x.desc || '') && !/^(Play|Pause) /.test(x.desc) && x.w < mid.w * .6 && x.cy < mid.cy + mid.h / 2 && x.cy > mid.cy - mid.h * 1.6);
const state = (v) => { const mid = midOf(v); const ring = mid ? ringOf(v, mid) : []; return { mid, ring, top: ring.find((x) => x.selected || x.checked), key: mid?.desc ?? '?' }; };
const swipe = (x1, y1, x2, y2, ms) => sh(`input swipe ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} ${ms}`);
// up and down with a finger that always moves: `input swipe` on GitHub's slow emulator lifts at the other end without a move, so Home stayed where it was and the narrow sizes never saw the circle (26 Dec)
const down = (n = 1) => { for (let i = 0; i < n; i++) drag(540, 1500, 540, 1000); }, up = (n) => { for (let i = 0; i < n; i++) drag(540, 700, 540, 1700, 4); };

let h = null, st = null;
for (let attempt = 0; attempt < 3 && !(st?.mid && h.some((x) => label(x) === 'Quick picks')); attempt++) {
  if (attempt > 0) { sh(`am force-stop ${PKG}`); await sleep(1000); launch(); await sleep(9000); }   // Quick picks are worked out as the app starts
  tapNav('Home'); await sleep(2500);
  await dismissGuide();
  up(4);
  await sleep(1500); h = await dumpSure(); st = state(h);
}
shot(S('1-home'));
check('the half circle is on Home', !!st.mid, (h || []).filter((x) => x.desc).map((x) => x.desc).slice(0, 8).join(' | '));
if (!st.mid) done();
const tabs = () => h.filter((x) => /^(Playlists|Quick picks)$/.test(label(x)) && x.cy < st.mid.cy);
const both = ['Playlists', 'Quick picks'].every((w) => tabs().some((x) => label(x) === w));
check('both sets are there', both);
check('five covers out, all inside the screen', st.ring.length === 5 && st.ring.every((x) => x.cx - x.w / 2 >= 0 && x.cx + x.w / 2 <= 1080), `${st.ring.length}`);
check('no greeting on the page (it is said in the search box, 4j5)', !h.some((x) => /^Good (morning|afternoon|evening)/.test(label(x)) && x.cy > (tabs()[0]?.cy ?? 0) - 60));

// 1. dragged sideways over the big cover, slowly
{
  const b = st; swipe(b.mid.cx + 100, b.mid.cy, b.mid.cx - 280, b.mid.cy, 1200); await sleep(1800);
  h = await dumpSure(); st = state(h); shot(S('2-slid'));
  check('a sideways drag slides it: the big cover changes', !!st.mid && st.key !== b.key, `${b.key} -> ${st.key}`);
  check('...the page did not scroll', !!st.mid && Math.abs(st.mid.cy - b.mid.cy) < 30);
  check('...the pick is at the top', !!st.top && Math.abs(st.top.cx - st.mid.cx) < 40 && st.top.cy < st.mid.cy, st.top?.desc ?? 'none');
}
// 2. held still before letting go: it stays; 3. a flick settles
{
  const { cx, cy } = st.mid, cmds = [`input motionevent DOWN ${cx + 100} ${cy}`];
  for (let i = 1; i <= 6; i++) cmds.push(`input motionevent MOVE ${cx + 100 - i * 50} ${cy}`);
  sh(cmds.join('; '), { timeout: 60000 }); await sleep(700);
  const held = state(await dumpSure()); sh(`input motionevent UP ${cx - 200} ${cy}`); await sleep(1500);
  st = state(await dumpSure()); check('dragged, held, let go: it stays', held.key === st.key, `${held.key} / ${st.key}`);
  const b = st; swipe(b.mid.cx - 150, b.mid.cy, b.mid.cx + 250, b.mid.cy, 90); await sleep(2500);
  const a = state(await dumpSure()); await sleep(800); st = state(await dumpSure());
  check('a flick turns it and it settles', a.key !== b.key && a.key === st.key && !!st.top && Math.abs(st.top.cx - st.mid.cx) < 40, `${b.key} -> ${a.key} / ${st.key}`);
}
// 4. a tap on a cover
{
  const t = st.ring.filter((x) => !x.selected && !x.checked)[0]; tapNode(t); await sleep(1800); h = await dumpSure(); st = state(h);
  check('a tap on a cover brings it to the top', st.top?.desc === t.desc && Math.abs(st.top.cx - st.mid.cx) < 40, `${t.desc} -> ${st.top?.desc}`);
}
// 5. the switch
if (both) {
  const b = st; tapNode(tabs().find((x) => label(x) === 'Quick picks')); await sleep(1800); h = await dumpSure(); st = state(h); shot(S('3-quick-picks'));
  check('Quick picks swaps the covers', !!st.mid && st.key !== b.key && !st.ring.some((x) => /^Playlist /.test(x.desc)), st.key);
}
// 6. up and down is the page's
{
  // (beside the covers' middle, but on the screen: since the cover grew, its whole width to the left of the middle was off the edge and no finger came down, 30 Dec)
  const b = st, x = Math.max(90, b.mid.cx - b.mid.w); drag(x, b.mid.cy + 300, x, b.mid.cy - 250); await sleep(1500);
  const s = state(await dumpSure()); check('an upward swipe scrolls the page', !s.mid || s.mid.cy < b.mid.cy - 200, `${b.mid.cy} -> ${s.mid?.cy ?? 'off'}`);
  shot(S('4-rows')); up(4); await sleep(1500); st = state(await dumpSure());
}
// 7. one tap plays
{
  tapNode(st.mid); await sleep(5000); h = await dumpSure(); const s = state(h); shot(S('5-playing'));
  check('one tap on the big cover plays', /^Pause /.test(s.key) || h.some((x) => label(x) === 'Pause'), s.key);
}
// 8. no DJ button floats over Home (4k8, 25 Dec)
{ await sleep(1500); h = await dumpSure(); shot(S('6-no-dj')); check('no DJ button on Home', !h.some((x) => /^(Ask the DJ how|Close the DJ helper)$/.test(x.desc || ''))); }
// 9. the line above a shelf (3u2): the title opens the list, its one Play plays the row and turns into Pause, a second press pauses
{
  const seen = async (re) => { for (let i = 0; i < 14; i++) { h = await dumpSure(); const there = () => h.find((x) => re.test(x.desc || '') && x.cy > 300 && x.cy < 1500); let n = there();
    // (pressed only once it stands still: the page was still sliding, and the press landed on the mix under the button, 30 Dec)
    for (let k = 0; n && k < 6; k++) { const was = n.cy; await sleep(500); h = await dumpSure(); n = there(); if (n?.cy === was) break; }
    if (n) return n; down(); await sleep(900); } return null; };
  for (const name of ['Mixes for you', 'Radio']) {
    const b = await seen(new RegExp(`^(Play|Pause) ${name}$`)); check(`${name}: one Play on its line`, !!b); if (!b) continue;
    check(`${name}: no See all button`, !h.some((x) => label(x) === 'See all'));
    tapNode(b); let on = null; for (let i = 0; i < 8 && !on; i++) { await sleep(1500); h = await dumpSure(); on = h.find((x) => x.desc === `Pause ${name}`); }
    check(`${name}: Play plays it`, !!on); shot(S('9-shelf-' + name.split(' ')[0]));
    if (on) { tapNode(on); await sleep(1500); h = await dumpSure(); check(`${name}: pressed again, it pauses`, h.some((x) => x.desc === `Play ${name}`)); }
  }
  const t = h.find((x) => x.clickable && x.cy > 200 && x.cy < 1700 && (label(x).startsWith('Mixes for you') || label(x).startsWith('Radio')) && !/^(Play|Pause)/.test(x.desc || '')) ?? h.find((x) => label(x) === 'Radio' && x.cy > 200 && x.cy < 1700);
  if (t) { tapNode(t); await sleep(2500); h = await dumpSure(); }
  check('the title opens the list', !!t && !h.some((x) => /^(Play|Pause) (Radio|Mixes for you)$/.test(x.desc || ''))); shot(S('9-shelf-open'));
  sh('input keyevent KEYCODE_BACK'); await sleep(1500); up(10); await sleep(1500);
}
// 9b. Artists on repeat, See all (3u3): a picture for the eye, the artists must be round
{
  let more = null; for (let i = 0; i < 26 && !more; i++) { h = await dumpSure(); more = h.find((x) => label(x).startsWith('Artists on repeat') && !/^(Play|Pause)/.test(x.desc || '') && x.cy > 300 && x.cy < 1800); if (!more) { swipe(540, 1500, 540, 1000, 500); await sleep(900); } }
  if (more) {
    tapNode(more); await sleep(3000); h = await dumpSure();
    check('Artists on repeat: See all opens', h.some((x) => /artists? you play most/.test(label(x)))); shot(S('9b-artists'));
    sh('input keyevent KEYCODE_BACK'); await sleep(1500);
  } else { check('Artists on repeat is on Home', false, h.map((x) => label(x)).filter(Boolean).slice(0, 14).join(' | ')); shot(S('9b-no-artists')); }
  for (let i = 0; i < 24; i++) swipe(540, 700, 540, 1700, 150); await sleep(1500);
}
// 10. where everything lives (3r8, 4a2): the picture opens your account and one row of Radio, Jam and Car mode; Import is in the Library, Jam and Car mode in Devices, the rest in Settings
{
  const names = () => h.map((x) => label(x) || x.desc || '');
  const has = (re) => names().some((n) => re.test(n));
  tapNode(h.find((x) => /^Account/.test(x.desc || label(x) || '') && x.cy < 500) ?? (h = await dumpSure()).find((x) => /^Account/.test(x.desc || label(x) || '') && x.cy < 500)); await sleep(2000); h = await dumpSure();
  check('the picture opens your account and its three shortcuts', has(/^Private session/) && has(/^Sign out/) && has(/^Radio$/) && has(/^Car mode$/) && !has(/^(Retro|Audio test|Import music|Server admin)$/)); shot(S('10-account'));
  sh('input keyevent KEYCODE_BACK'); await sleep(1200);
  const go = async (tab, row, opened) => {
    h = await dumpSure(); const t = h.find((x) => label(x) === tab && x.cy > 2050); if (t) { tapNode(t); await sleep(2500); }
    let r = null; for (let i = 0; i < 9 && !r; i++) { h = await dumpSure(); r = h.find((x) => label(x).split(',')[0].startsWith(row) && x.cy > 250 && x.cy < 1950); if (!r) { swipe(540, 1500, 540, 1000, 500); await sleep(900); } }
    if (r) { tapNode(r); await sleep(3000); h = await dumpSure(); for (let i = 0; i < 8 && !has(opened); i++) { await sleep(1500); h = await dumpSure(); } }
    check(`${tab}: ${row} opens`, !!r && has(opened) && !h.some((x) => label(x) === tab && x.cy < 300), names().filter(Boolean).slice(0, 5).join(' | ')); shot(S('10-' + row.replace(/\W/g, '')));
    sh('input keyevent KEYCODE_BACK'); await sleep(1800);
  };
  await go('Library', 'Import music', /Import/); await go('Devices', 'Jam', /Jam/); await go('Devices', 'Car mode', /visuali[sz]er|^(close|leave|exit) car mode/i); await go('Settings', 'Audio test', /Audio test/); await go('Settings', 'Downloads', /Downloads/);
  h = await dumpSure(); const home = h.find((x) => label(x) === 'Home' && x.cy > 2050); check('back in the app', !!home); if (home) { tapNode(home); await sleep(2500); }
  const look = async (w) => { const v = await dumpSure(); const at = v.filter((x) => (label(x) || x.desc) && Math.abs(x.cx - 540) <= x.w / 2 && Math.abs(x.cy - 700) <= x.h / 2).map((x) => label(x) || x.desc); console.log(`  LOOK ${w}: selected=${v.filter((x) => x.selected || x.checked).map((x) => label(x) || x.desc).join('/')} | under the finger: ${at.join(' / ')} | ${v.map((x) => label(x) || x.desc).filter(Boolean).slice(0, 10).join(' | ')}`); shot(S('11-' + w)); };
  await look('home'); for (let i = 0; i < 6; i++) { swipe(540, 700, 540, 1700, 150); await look('swipe' + i); } await sleep(1500);
}
// 11. narrow phones
{
  const dens = Number((/(\d+)/.exec(sh('wm density', { quiet: true }) || '') || [0, 420])[1]);
  for (const dp of [360, 320]) {
    const px = Math.round(dp * dens / 160); sh(`wm size ${px}x2400`, { quiet: true }); await sleep(2500);
    const s = state(await dumpSure()); check(`${dp} dp: it fits`, !!s.mid && s.ring.length === 5 && s.ring.every((x) => x.cx - x.w / 2 >= 0 && x.cx + x.w / 2 <= px), `${s.ring.length}`); shot(S(`8-${dp}`));
  }
}
done();
