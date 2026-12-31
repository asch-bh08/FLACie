// The sweep's phone checks (docs/audit-sweep-list-2026-12-19.md, section 1, rows S15-S21): looks and moves that only the screen shows, read off the
// emulator's screen (where things are, and the colours in its screenshots via sweep-pixels.py), not taken from the app's own state.
// Started by run-android.ps1 -Driver sweep-android.mjs (its sign-in is smoke-android.mjs's). Shots in --shots.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, adb, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, keysAway, shot as shot0, waitUi, mediaSession, openSongs, drag, openSignIn } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/sweep');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`sweep: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const px = (what, ...a) => { try { return JSON.parse(String(execFileSync('python', ['-I', path.join(here, 'sweep-pixels.py'), what, ...a.map(String)]))); } catch (e) { console.log('pixels:', String(e).slice(0, 200)); return null; } };
// without its picture reader every check on a picture failed as if the app were wrong (26 Dec, no Pillow on GitHub's machine): say that instead
try { execFileSync('python', ['-I', '-c', 'from PIL import Image'], { stdio: 'ignore' }); } catch { console.log('FAIL this machine cannot read pictures: python has no Pillow (pip install pillow)'); process.exit(1); }
// a screenshot that came back all black (the host GPU's screencap goes blank after a while; adbui only catches a tiny file): the emulator's own instead
const shot = (f) => { shot0(f); const c = px('at', f, 100, 600, 540, 1200, 900, 1800); if (c && c.every((x) => x[0] + x[1] + x[2] === 0)) { try { adb(['emu', 'screenrecord', 'screenshot', path.resolve(f)], { quiet: true, timeout: 30000 }); } catch { } } };
const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 999;

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
ui = await openSignIn(ui);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
await keysAway(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const go = async (name) => { for (let i = 0; i < 6; i++) { if (tapNav(name)) { await sleep(1500); return true; } await sleep(700); } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
const finger = (what, x, y) => sh(`input motionevent ${what} ${x} ${y}`);
const snap = (name) => { const f = path.join(SHOTS, name + '.png'); shot(f); return f; };
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}
// the bar: the widest thing round its Next button, at the foot
const barBox = (u) => { const nx = hideBtn(u); if (!nx) return null; return (u.filter((x) => x.x1 <= nx.x1 && x.x2 >= nx.x2 && x.y1 <= nx.y1 && x.y2 >= nx.y2 && x.w > 700 && x.h < 400).sort((a, b) => a.h - b.h)[0]) ?? null; };

for (const n of [0, 1, 2]) await playSong(n);

// ---- S21 (queue 1e8): song rows: the Hi-Res tag never sits over the artist line, and no title is cut ----
{
  const rowsCheck = (u, where) => {
    const tags = u.filter((x) => /Hi-Res/i.test(label(x)) && x.h < 120);
    const words = u.filter((x) => x.text && !/Hi-Res|FLAC|MP3|M4A|ALAC|AAC|OGG|OPUS|WAV/i.test(x.text) && x.h < 120);
    const over = [];
    for (const t of tags) for (const w of words) {
      const ox = Math.min(t.x2, w.x2) - Math.max(t.x1, w.x1), oy = Math.min(t.y2, w.y2) - Math.max(t.y1, w.y1);
      if (ox > 2 && oy > 2) over.push(`${label(t)}@${t.x1},${t.y1} over "${w.text}"@${w.x1},${w.y1}`);
    }
    const cut = u.filter((x) => /…|\.\.\.$/.test(x.text)).map((x) => x.text);
    check(`S21 ${where}: the Hi-Res tag is never over the artist line`, tags.length > 0 && over.length === 0, `${tags.length} tags; ${over.slice(0, 3).join(' | ')}`);
    check(`S21 ${where}: no song name cut with "…"`, cut.length === 0, cut.slice(0, 3).join(' | '));
  };
  await go('Library'); await openSongs();
  // (the mock's 24-bit songs are Song 6, 16, 26 ... and 7, 17 ...: the list searched for them)
  { const u = await dumpSure(); const f = u.find((x) => /^Search songs by/.test(label(x)) || (/EditText/.test(x.cls) && x.cy < 1000)); if (f) { tapNode(f); await sleep(700); typeText('Song 6'); await sleep(1500); key('KEYCODE_BACK'); await sleep(1200); } }
  rowsCheck(await dumpSure(), 'Library songs'); snap('s21-library-rows');
  { const u = await dumpSure(); const r = u.filter((n) => /^Song 6\d?$/.test(label(n)) && n.cy > 500 && n.cy < 1800)[0]; if (r) { tapAt(400, r.cy); await sleep(2500); } }
  await go('Home'); await sleep(2500);
  // Home's list under the pick (Up next): scrolled into view
  { const u = await dumpSure(); const d = u.find((x) => label(x) === 'Done' && x.cy < 1900); if (d) { tapNode(d); await sleep(1500); } }
  let hu = await dumpSure();
  for (let i = 0; i < 5 && !hu.some((x) => /Hi-Res/i.test(label(x)) && x.cy < 1900); i++) { sh('input swipe 540 1600 540 1000 500'); await sleep(1000); hu = await dumpSure(); }
  snap('s21-home-rows');
  if (hu.some((x) => /Hi-Res/i.test(label(x)))) rowsCheck(hu, 'Home rows'); else console.log('S21 Home rows: no Hi-Res song in view', hu.map(label).filter(Boolean).slice(0, 30).join(' | '));
}

// ---- S19 (queue 1n5, 1n9) and S20 (1g0, 1g1, 1g3, 1f6, 1f8): Home ----
{
  sh(`am force-stop ${PKG}`); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(7000);
  await go('Home'); await sleep(3000);
  const u = await dumpSure(); const f = snap('s19-home-top');
  // (a phone's Home has no greeting since 4h5: it begins with search and the radio, under the Setting up card while that is there; the big greeting is beside the half circle on a wide screen)
  const first = u.find((x) => /^(Setting up FLACie|RADIO|Radio\b.*)$/.test(label(x)) && x.cy < 700);
  check('S19: Home begins with its radio, or the Setting up card', !!first, first ? `${label(first)} at ${first.y1}` : u.map(label).filter(Boolean).slice(0, 12).join(' | '));
  // the hero art runs down from the top and fades into the page: one column down the left margin, compared with the page's own colour at the foot
  const col = px('column', f, 30, 200, 1700, 20);
  if (col) {
    const ground = px('at', f, 30, 1750)?.[0];
    const d = col.map(([y, c]) => [y, dist(c, ground)]);
    const steps = d.slice(1).map((v, i) => Math.abs(v[1] - d[i][1]));
    const top = Math.max(...d.filter(([y]) => y < 500).map(([, v]) => v)), low = d.filter(([y]) => y > 1300).map(([, v]) => v);
    console.log('S19 column (y, distance from the page colour):', JSON.stringify(d.filter((_, i) => i % 4 === 0)));
    check('S19: the hero art is behind the top of Home', top > 40, `colour at the top ${top} away from the page's`);
    check('S19: ...and fades into the page down the screen (no hard edge)', Math.max(...steps) < 45 && Math.max(...low) < 25, `largest step ${Math.max(...steps)}, at the foot ${Math.max(...low)}`);
  }
  // Home's Welcome and Setting up cards put away (Got it, Done): the Setting up card's orange words would be taken for the chip's ring in S16
  for (let i = 0; i < 8; i++) {
    const v = await dumpSure();
    const g = v.find((x) => label(x) === 'Got it' && x.cy < 1900) ?? v.find((x) => label(x) === 'Done' && x.cy < 1900);
    if (g) { tapNode(g); await sleep(1200); continue; }
    if (!v.some((x) => /^(Welcome to FLACie|Setting up FLACie|FOR THE SERVER'S ADMIN)$/.test(label(x)))) break;
    sh('input swipe 540 1600 540 900 400'); await sleep(900);
  }
  for (let i = 0; i < 4; i++) { sh('input swipe 540 600 540 1700 300'); await sleep(400); }
  // S20 (the dial, its pick, one row of buttons, a short list) is in sweep-radio-android.mjs: the dial's quick picks need FLACie Web beside the phone
}

// ---- S17 (queue 2h3): the band round the player bar is the page's colour; the seek line still shows ----
{
  const u = await dumpSure(); const b = barBox(u); const f = snap('s17-bar-band');
  if (!b) check('S17: the bar shows', false);
  else {
    const tabs = u.filter((x) => /^(Home|Search|Library|Devices)$/.test(label(x)) && x.cy > b.y2);
    const tabY = tabs.length ? Math.max(...tabs.map((t) => t.y2)) + 4 : b.y2 + 60;
    // beside the bar, under it (between it and the tabs) and the tab bar's own ground
    const [beside, below, tabGround, above] = px('at', f, 6, b.cy, 6, b.y2 + 6, 6, tabY, 6, b.y1 - 40) ?? [];
    console.log('S17 bar', JSON.stringify({ b: [b.x1, b.y1, b.x2, b.y2], beside, below, tabGround, above }));
    check('S17: beside the bar is the tab bar\'s colour (no band)', dist(beside, tabGround) < 24, `${beside} vs ${tabGround}`);
    check('S17: ...and under the bar too', dist(below, tabGround) < 24, `${below} vs ${tabGround}`);
    const runs = px('runs', f, b.x1, b.x2, b.y1 - 6, b.y1 + 14) ?? [];
    const line = runs.filter(([, n, c]) => n >= 8 && c[0] > 150);
    console.log('S17 rows at the bar top', JSON.stringify(runs.map(([y, n, c]) => [y, n, c])));
    check('S17: the seek line still shows on the bar\'s top edge', line.length > 0, line.length ? `rows ${line.map(([y, n]) => y + ':' + n).join(' ')}` : 'no line found');
  }
}

// ---- S15 (queue 2g6): Stop in the hold menus is the same FLACie rounded square as Shuffle and Repeat ----
{
  const tile = (u, name) => u && u.find((x) => new RegExp('^' + name + ', ').test(x.desc || ''));
  const b = hideBtn(await dumpSure());
  if (b) {
    sh(`input swipe 420 ${b.cy} 420 ${b.cy} 900`); await sleep(1600);
    const u = await dumpSure(); snap('s15-bar-held');
    const [s, r, st] = [tile(u, 'Shuffle'), tile(u, 'Repeat'), tile(u, 'Stop')];
    check('S15: holding the bar: Stop is a tile the same size as Shuffle and Repeat', !!s && !!r && !!st && Math.abs(st.w - s.w) <= 4 && Math.abs(st.h - s.h) <= 4 && Math.abs(r.w - s.w) <= 4 && Math.abs(st.cy - s.cy) <= 4,
      [s, r, st].map((x) => x ? `${label(x)} ${x.w}x${x.h}@${x.cx},${x.cy}` : 'missing').join(' | '));
    tapAt(540, 400); await sleep(1500);
  } else check('S15: the bar to hold', false);
}

// ---- S16 (queue 1k5): the chip pulled down: the bar comes out under the finger, in the middle, and settles straight down ----
{
  let u = await dumpSure(); const b = hideBtn(u);
  // (140 ms was a swipe with hardly a move in it on a slow machine; a second one is said, and a bar that still stands is a picture)
  for (let i = 0; b && i < 2 && !cover(u); i++) { if (i) console.log('S16: the bar stood after the first swipe'); sh(`input swipe 250 ${b.cy} 1000 ${b.cy} 300`); await sleep(2500); u = await dumpSure(); }
  const chip = cover(u);
  if (!chip) { snap('s16-no-chip'); check('S16: the chip at the top', false, b ? 'the bar was swiped twice' : 'no bar to swipe: ' + u.map(label).filter(Boolean).slice(0, 12).join(' | ')); }
  else {
    // the chip held with a finger, moved down step by step; at each stop the bar's place is read while the finger is still down
    const seen = [];
    finger('DOWN', chip.cx, chip.cy);
    let prev = 0;
    for (const d of [100, 250, 450, 700, 950, 1150]) {
      for (let k = 1; k <= 3; k++) { const y = prev + (d - prev) * k / 3; finger('MOVE', Math.round(chip.cx + (540 - chip.cx) * Math.min(1, y / 450)), Math.round(chip.cy + y)); }
      prev = d;
      await sleep(250);
      const v = dump() || []; const nx = v.find((x) => label(x) === 'Next' && x.cy > 900);
      const box = nx ? (v.filter((x) => x.x1 <= nx.x1 && x.x2 >= nx.x2 && x.y1 <= nx.y1 && x.y2 >= nx.y2 && x.w > 200 && x.h < 400).sort((a, c) => a.h - c.h)[0]) : null;
      seen.push({ d, bar: box ? [box.x1, box.y1, box.x2, box.y2, box.cx] : null });
      if (d === 450 || d === 950) { const f = snap('s16-chip-pulled-' + d); const y = Math.round(chip.cy + d); seen.at(-1).blob = px('blob', f, 0, y - 160, 1080, y + 160, 232, 119, 79); }
    }
    finger('UP', 540, chip.cy + 1150); await sleep(2200);
    const end = barBox(await dumpSure()); snap('s16-bar-back');
    console.log('S16 bar while pulled', JSON.stringify(seen), 'end', end ? [end.x1, end.y1, end.x2, end.y2] : null);
    const got = seen.filter((s) => s.bar);
    check('S16: pulled down, the bar is back at the foot', !!end && end.cy > 1700, end ? `${end.cy}` : 'no bar');
    const held = seen.filter((s) => s.blob);
    check('S16: while pulled, what comes out is under the finger in the middle, not off to one side', held.length === 2 && held.every((s) => s.blob.n > 20 && Math.abs(s.blob.x - 540) <= 40 && Math.abs(s.blob.y - (chip.cy + s.d)) <= 120),
      held.map((s) => `${s.d}: ${JSON.stringify(s.blob)}`).join(', '));
  }
}

// ---- S18 (queue 1w2): the visualiser "Behind everything": the picked graph moves under the whole upright page, top bar included ----
{
  let u = await dumpSure(); const b = hideBtn(u) || barBox(u);
  if (b) { tapAt(420, b.cy); await waitUi(isNp, 8000, 700); await sleep(1500); }
  { const v = dump(); const ok = v && v.find((x) => label(x) === 'OK'); if (ok) { tapNode(ok); await sleep(600); } }
  u = await dumpSure(); const vb = u.find((x) => /^Visual/.test(label(x)) && x.cy > 1700);
  if (!vb) check('S18: the Visuals button', false);
  else {
    tapNode(vb); await sleep(3000);
    // a still check (the emulator's sound gives the graphs nothing to move with): the same page with a boxed graph (Spectrogram), then with Aura,
    // one of the two drawn edge to edge behind everything; what changes between the two shots is Aura, under the top bar and across the width
    // a tile off the wall, then on with a swipe, as a finger does it (the arrows are gone since 27 Dec, 4s4): seventeen graphs no longer stand on one screen, and a tap to go back to the wall opened the tile under it (26 Dec: Aura never picked)
    const open = (v) => v.map((x) => /^(.+?)\. .*Tap for all the graphs/.exec(x.desc || label(x))?.[1]).find(Boolean);
    const pickGraph = async (name) => { for (let i = 0; i < 22; i++) { const v = await dumpSure(), now = open(v);
      if (now === name) { await sleep(2500); return true; }
      if (now) { drag(860, 1000, 220, 1000); await sleep(1500); continue; }
      const n = v.find((x) => /^(Ribbons|Spectrum|Spectrogram|Loudness)$/.test(label(x)) && x.cy > 250 && x.cy < 1500);
      if (n) tapNode(n); await sleep(1200); } return false; };
    const boxed = await pickGraph('Spectrogram');
    const f1 = snap('s18-boxed');
    const c = await pickGraph('Aura');
    const f2 = snap('s18-behind');
    // what changed: across the graph's room, and below it, under the song's name and the seek line (the player drawn over the graph)
    const mid = px('diff', f1, f2, 480, 1250), under = px('diff', f1, f2, 1420, 1760);
    console.log('S18 pixels Aura changed by thirds, middle', JSON.stringify(mid), 'under the player', JSON.stringify(under));
    check('S18: Spectrogram, then Aura picked', boxed && c);
    check('S18: the picked graph runs across the whole width (not in a box)', !!mid && mid.thirds.every((x) => x > 300), JSON.stringify(mid?.thirds));
    check('S18: ...and behind the player, under the song and the seek line', !!under && under.thirds.reduce((a, x) => a + x, 0) > 2000, JSON.stringify(under?.thirds));
  }
}
done();
