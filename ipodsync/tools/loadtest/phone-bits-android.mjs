// Small phone fixes, checked on the emulator against the mock (22 Dec): the profile button (3t8), search and its keyboard (3t5), the cover back to
// Now Playing (3t4), a film on another device (3t7), nothing under the DJ button (3n2).   run-android.ps1 -Apk <apk> -Driver phone-bits-android.mjs
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, find, has, label, tapNode, tapAt, typeText, key, shot, waitUi, onScreen } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';
import { signIn } from './signin-ui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)), SHOTS = arg('shots', '.'), MOCK = `http://127.0.0.1:${PORT}`;
setAdb(arg('adb', ''));
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--streamms', '300', ...(process.argv.join(' ').includes('barhard') ? ['--long', '1'] : [])], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
requireEmulator(); await requireMock(MOCK);
const anim = (v) => { for (const k of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${k} ${v}`, { quiet: true }); };
anim(1); process.on('exit', () => { try { anim(0); if (process.argv.join(' ').includes('menu')) sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true }); } catch { } });

// --parts profile,search,device,cover: only these; 'new' by itself or first: it wants an account that has played nothing
const PKG = 'app.flacie';
const PARTS = arg('parts', 'profile,search,device,cover').split(',');
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${more ? ` (${more})` : ''}`); };
const S = (n) => shot(path.join(SHOTS, n + '.png'));
// (a screen that is still moving can't be read: again, rather than going on from the wrong page without a word)
const tab = async (name) => { let n = null; for (let i = 0; i < 6 && !n; i++) { n = find(dump(), new RegExp(`^${name}$`), { minY: 2100 }); if (!n) await sleep(1200); } if (n) tapNode(n); else console.log(`  the ${name} tab was not found`); await sleep(1500); };
const keyboard = () => /mInputShown=true/.test(sh('dumpsys input_method', { quiet: true }));
const accountAt = () => dump()?.find((n) => /^Account: /.test(label(n)));
const menuOpen = () => has(dump(), 'Sign out');
// Back only ever shuts an open menu: on Home it would leave the app, and every later try would fail with it
const shut = async () => { for (let k = 0; k < 3 && menuOpen(); k++) { key('KEYCODE_BACK'); await sleep(900); } };

// --density 540 --font 1.3: a 320 dp phone with big text (only ever on an emulator: signIn insists on one)
const flag = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
try {
  requireEmulator(); sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true });   // a run before this one may have left its own (23 Dec)
  if (flag('density')) sh(`wm density ${Number(flag('density'))}`); if (flag('font')) sh(`settings put system font_scale ${Number(flag('font'))}`);
  await signIn(`http://10.0.2.2:${PORT}`);
  await tab('Home'); const got = find(dump(), 'Got it'); if (got) { tapNode(got); await sleep(700); }

  // 3r4: an account with no playlists that has played nothing still has the big cover on Home, one tap from playing
  if (PARTS.includes('new')) {
    const big = await waitUi((n) => n.some((x) => /^Play /.test(x.desc || '') && x.w > 200), 20000, 2000);
    check('3r4 a new account has the big cover', !!big); S('new-home');
  }

  // 4a2: one row of shortcuts in the profile menu, whole on the smallest phone with big text too, and each opens its own page
  if (PARTS.includes('menu')) {
    const open = async () => { const b = accountAt(); tapAt(b.cx, b.cy); await sleep(1300); return dump() ?? []; }, WANT = ['Radio', 'Jam', 'Car mode'];
    const row = (u) => WANT.map((w) => u.find((n) => label(n) === w));
    for (const [size, dens, font, name] of [['', '', 1, 'usual'], ['1080x1920', 540, 1, 'small'], ['1080x1920', 540, 1.3, 'small-big-text']]) {
      if (size) sh(`wm size ${size}; wm density ${dens}`, { quiet: true }); sh(`settings put system font_scale ${font}`, { quiet: true }); await sleep(3500);
      const r = row(await open()); S(`menu-${name}`);
      check(`4a2 ${name}: the three are there, in one row`, r.every(Boolean) && Math.max(...r.map((n) => n.cy)) - Math.min(...r.map((n) => n.cy)) <= 2, r.map((n) => n && `${n.cx},${n.cy}`).join(' '));
      await shut();
    }
    sh('wm size reset; wm density reset; settings put system font_scale 1.0', { quiet: true }); await sleep(3000);
    for (const [w, seen] of [['Radio', /^(Radio|Find a station.*|Popular near you)$/], ['Jam', /Start a Jam|Jam code|Join/i], ['Car mode', /Leave car mode|Exit car mode|Close car mode|Car mode/i]]) {
      const n = (await open()).find((x) => label(x) === w); if (!n) { check(`4a2 ${w} opens`, false, 'no tile'); continue; }
      tapNode(n); await sleep(2500); const u = dump() ?? []; S(`menu-${w.replace(' ', '-').toLowerCase()}`);
      check(`4a2 ${w} opens its page and the menu closes`, u.some((x) => seen.test(label(x))) && !has(u, 'Sign out'), u.map(label).filter(Boolean).slice(0, 6).join(' | '));
      for (let k = 0; k < 3 && !accountAt(); k++) { key('KEYCODE_BACK'); await sleep(1300); }
    }
  }
  // 3t8: open and close, quicker and quicker; straight after a tab change; just after a flick
  if (PARTS.includes('profile')) {
  let b = accountAt(); let opened = 0;
  for (let i = 0; i < 5; i++) { tapAt(b.cx, b.cy); await sleep(900); if (menuOpen()) opened++; await shut(); }
  check('3t8 the profile button opens its menu each time', opened === 5, `${opened}/5`);
  opened = 0;
  // (under a tenth of a second is no person's second tap: Android still sends it to the menu's window, 22 Dec)
  const said = [], gaps = [0.15, 0.2, 0.25, 0.15, 0.2, 0.3];
  for (const g of gaps) {
    tapAt(b.cx, b.cy); await sleep(1200); if (!menuOpen()) { said.push(`${g} not open to begin with`); await shut(); continue; }
    // the emulator's own clock says how far apart the two taps really were: a slow one is told from an app that lets the tap go
    const ms = sh(`a=$(date +%s%N); input tap 540 2250; sleep ${g}; input tap ${b.cx} ${b.cy}; b=$(date +%s%N); echo $(( (b-a)/1000000 ))`, { quiet: true }).trim(); await sleep(900);   // shut it, and again while it rolls up
    const again = menuOpen(); if (again) opened++; said.push(`${g} ${again ? 'open' : 'shut'} in ${ms} ms`); await shut();
  }
  check('3t8 a tap while the menu rolls up opens it again', opened === gaps.length, `${opened}/${gaps.length}: ${said.join(', ')}`);
  opened = 0;
  const lib = find(dump(), 'Library', { minY: 1800 }), home = find(dump(), 'Home', { minY: 1800 });
  for (let i = 0; i < 6; i++) {
    const t = i % 2 ? home : lib;
    sh(`input tap ${t.cx} ${t.cy}; sleep 0.15; input tap ${b.cx} ${b.cy}`); await sleep(1100);
    if (menuOpen()) opened++; else console.log(`  not open after tab ${i}`); await shut();
  }
  check('3t8 a tap while the page slides in opens it', opened === 6, `${opened}/6`);

  }
  // 3t5: typing keeps the top result in view, the keyboard's search key puts the keyboard away
  if (PARTS.includes('search')) {
  await tab('Search');
  const box = dump()?.find((n) => /Songs, albums, artists/.test(label(n))); tapAt(box.cx, box.cy); await sleep(1200);
  check('3t5 the box brings the keyboard', keyboard());
  typeText('song'); await sleep(900); typeText(' 12'); await sleep(2500);
  S('search-typing');
  // the keyboard's top edge: Android's own window list
  const top = Number(/InputMethod[\s\S]{0,4000}?touchable region=SkRegion\(\(\d+,(\d+)/.exec(sh('dumpsys window windows', { quiet: true }))?.[1] ?? 1500);
  const seen = dump()?.filter((n) => /Song 12\b/.test(label(n)) && !/EditText/.test(n.cls) && n.cy > 300) ?? [];
  check('3t5 the top result shows above the keyboard', keyboard() && seen.some((n) => n.cy < top), `keyboard at ${top}, results at ${seen.map((n) => n.cy).slice(0, 4)}`);
  key('KEYCODE_ENTER'); await sleep(1200);
  check('3t5 the search key hides the keyboard', !keyboard());
  check('3t5 the results stay', has(dump(), 'Song 12'));
  S('search-entered');
  // the same from the box at the top of Home
  // (Home's box holds the same words as Search's: what was typed there is taken out first, then it is an empty box called Search again)
  await tab('Home'); const left = dump()?.find((n) => label(n) === 'Clear search' && n.cy < 500); if (left) { tapNode(left); await sleep(1200); }
  const home = dump()?.find((n) => (n.desc === 'Search' || n.text === 'Search') && n.cy < 500);
  if (!home) check('3t5 Home has its search box', false, onScreen());
  else {
    tapNode(home); await sleep(1200); typeText('song'); await sleep(900); typeText(' 12'); await sleep(2500); S('home-search-typing');
    check('3t5 Home: the top result shows above the keyboard', keyboard() && (dump() ?? []).some((n) => /Song 12\b/.test(label(n)) && !/EditText/.test(n.cls) && n.cy > 200 && n.cy < 1400));
    key('KEYCODE_ENTER'); await sleep(1500);
    check('3t5 Home: the search key hides the keyboard', !keyboard());
    check('3t5 Home: and the results stay', has(dump(), 'Song 12')); S('home-search-entered');
    key('KEYCODE_BACK'); await sleep(1500);
  }
  }

  // 3t7: a film on another device is not music; a song there is
  if (PARTS.includes('device')) {
  const strip = async (what) => { await fetch(`${MOCK}/__session?play=${what}`); await sleep(1000); sh('am start -n app.flacie/com.ipodemu.ui.MainActivity', { quiet: true }); await tab('Home'); return waitUi((n) => has(n, 'Listening on'), what === 'song' ? 45000 : 25000, 2000); };
  check('3t7 a song on another device shows its strip', await strip('song'));
  S('device-song');
  await fetch(`${MOCK}/__session?play=film`); await sleep(35000);
  const ui = dump(); check('3t7 a film shows no strip', ui && !has(ui, 'Listening on') && !has(ui, 'Endless Voyage')); S('device-film');
  await tab('Devices'); await sleep(5000);
  const dev = dump(); check('3t7 Devices lists Chrome without the film', has(dev, 'Chrome') && !has(dev, 'Endless Voyage')); S('devices-film');
  await fetch(`${MOCK}/__session?play=none`);
  }

  // 3t4: the small cover on Visualisers / Info goes back to the big one
  if (PARTS.includes('cover')) {
  await tab('Library');
  const tile = () => dump()?.find((n) => /^Songs$/.test(label(n)) && n.cy > 300 && n.cy < 2050);   // (below the first screen)
  let songs = tile(); for (let i = 0; i < 5 && !songs; i++) { sh('input swipe 540 1600 540 900 400'); await sleep(1200); songs = tile(); }
  tapNode(songs); await sleep(1500);
  const rows = await waitUi((n) => find(n, /^Song \d+$/, { minY: 500 }), 15000, 1000); tapNode(find(rows, /^Song \d+$/, { minY: 500 })); await sleep(2500);
  const bar = await waitUi((n) => find(n, /^Song \d+$/, { minY: 1930 }), 15000, 1000); tapNode(find(bar, /^Song \d+$/, { minY: 1930 })); await sleep(2000); S('np');
  // 3t2: the quality's chip is on a line of its own under the artist, and no source word is beside them
  { const n = dump() ?? [], chip = n.find((x) => /kHz|kbps|^(Hi-Res|FLAC|MP3|AAC|ALAC|OPUS)\b/i.test(label(x)));
    const beside = chip ? n.filter((x) => x !== chip && label(x) && Math.abs(x.cy - chip.cy) < 25 && !/kHz|kbps|Streaming|liked songs|^Playing from Jellyfin$/i.test(label(x))) : [];   // (the small Jellyfin mark stands beside the quality on purpose: 4d2, 4k9)
    check('3t2 the quality has its own line', !!chip && beside.length === 0, chip ? beside.map(label).join(' | ') : 'no quality chip');
    check('3t2 no source word on Now Playing', !n.some((x) => /^(Jellyfin|SoundCloud)$/i.test(label(x)))); }
  for (const p of ['Visuals', 'Info', 'Lyrics']) {
    const pill = dump()?.find((n) => new RegExp(p === 'Lyrics' ? '^Lyrics$' : `^(${p}|Visualisers|Song info)$`).test(label(n)) && n.cy > 1500 && (p === 'Info') === /info/i.test(label(n)));
    if (!pill) { check(`3t4 ${p} page`, false, `no button: ${(dump() ?? []).map(label).filter(Boolean).slice(0, 40).join(' | ')}`); continue; }
    tapNode(pill); await sleep(1800); S(`np-${p.toLowerCase()}`);
    // the lyrics' and the graphs' ground moves while music plays, and Android reads no screen that never rests: the music rests for the look
    if (p !== 'Info') { key('KEYCODE_MEDIA_PAUSE'); await sleep(1500); }
    const back = await waitUi((n) => find(n, 'Back to the cover'), 12000, 800).then((n) => n && find(n, 'Back to the cover')); if (!back) { check(`3t4 ${p}: the small cover is a button`, false, onScreen()); continue; }
    tapNode(back); await sleep(150); S(`np-${p.toLowerCase()}-flying`); await sleep(1300);
    const after = dump(); check(`3t4 ${p}: a tap on the small cover goes back`, !!after && !find(after, 'Back to the cover'), after ? '' : onScreen());   // (a screen that could not be read proved nothing, and passed)
  }
  S('np-back');
  }
  // 3g9: a song kept offline from its own menu is counted on Library's Offline tile
  if (PARTS.includes('offline')) {
    const go = async (re, minY = 0, maxY = 1e9) => { const n = await waitUi((u) => u.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY), 15000, 1000); const t = n?.find((x) => re.test(label(x)) && x.cy > minY && x.cy < maxY); if (!t) throw new Error(`not found: ${re}`); tapNode(t); await sleep(1500); };
    const down = async (re) => { for (let i = 0; i < 7; i++) { const n = dump()?.find((x) => re.test(label(x)) && x.cy > 300 && x.cy < 2050); if (n) return n; sh('input swipe 540 1600 540 900 400'); await sleep(1100); } return null; };
    await tab('Library'); tapNode(await down(/^Songs$/)); await sleep(1500);
    await go(/^More (options )?for /, 400, 1900); const save = await down(/^Save offline$/); if (!save) throw new Error('no Save offline in the menu'); tapNode(save); await sleep(1500);
    await go(/^Save 1 song$/); await sleep(9000);
    key('KEYCODE_BACK'); await sleep(1500); await tab('Library'); for (let i = 0; i < 4; i++) { sh('input swipe 540 700 540 1900 200'); await sleep(700); } const tile = await down(/^Offline( music)?$/); S('offline-tile');
    check('3g9 Library has the Offline tile', !!tile); check('3g9 and it counts the song', !!find(dump(), /^1 song(,|$)/));
  }
  // 3e8: from the tap to the first frame that answers it, and to the menu standing still, seven times each, by Android's own clocks (the touch in its
  // events log, the frames in gfxinfo); then in the hard cases: no connection, a small phone with big text
  if (PARTS.includes('opens')) {
    const med = (l) => [...l].sort((x, y) => x - y)[Math.floor(l.length / 2)];
    const frames = () => sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => {
      const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','), at = h.indexOf('FrameCompleted'); if (at < 0) return [];
      return l.slice(1).map((r) => Number(r.split(',')[at]) / 1e6).filter((x) => x > 0 && x < 1e15); }).sort((x, y) => x - y);
    const touched = () => Number(/(\d+\.\d+).*input_interaction/.exec(sh('logcat -d -b events -v monotonic', { quiet: true }).split('\n').filter((l) => /input_interaction/.test(l))[0] ?? '')?.[1] ?? NaN) * 1000;
    const timed = async (name, btn, open) => {
      const first = [], still = []; let missed = 0, unclocked = 0;
      // (the screen sometimes can't be read while it still moves: read again. One of eight openings counted as missed that way, though all seven had their frames, 23 Dec)
      const look = async (which) => { let u = []; for (let k = 0; k < 3; k++) { u = dump() ?? []; if (open(u)) return; await sleep(700); } missed++; console.log(`  ${name}, ${which}: not open; on screen: ${u.map(label).filter(Boolean).slice(0, 10).join(' | ') || 'nothing readable'}`); };
      // Android notes a touch in its events log only when it lands in another window than the last one did: open and close it once first, so that the
      // last touch was the menu's own each time (23 Dec: the first of the seven had no clock and was counted as a menu that did not open)
      { const b = btn(); if (b) { tapAt(b.cx, b.cy); await sleep(1300); await look('the first, not timed'); key('KEYCODE_BACK'); await sleep(900); } }
      for (let i = 0; i < 7; i++) {
        const b = btn(); if (!b) { missed++; await sleep(800); continue; }
        await sleep(600); sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); tapAt(b.cx, b.cy); await sleep(1300);
        const t = touched(), f = frames().filter((x) => x > t && x < t + 1200); if (f.length) { first.push(Math.round(f[0] - t)); still.push(Math.round(f.at(-1) - t)); } else unclocked++;
        await look(`time ${i + 1}`);
        if (i === 6) S(`opens-${name.replace(/\W+/g, '-')}`);
        key('KEYCODE_BACK'); await sleep(900);
      }
      console.log(`  ${name}: first answer ${med(first)} ms (${first.join(', ')}), standing still ${med(still)} ms (${still.join(', ')})`);
      check(`3e8 ${name} opens each time`, missed === 0, `${missed} missed`); check(`3e8 ${name} is timed`, first.length >= 5, `${unclocked} without a clock`); return [med(first), med(still)];
    };
    const rowMore = () => dump()?.find((n) => /^More (options )?for /.test(label(n)) && n.cy > 500 && n.cy < 1700), inSong = (u) => has(u, 'Play next') || has(u, 'Add to playlist');
    const toSongs = async () => { await tab('Library'); let n = null; for (let i = 0; i < 7 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1000); } } if (!n) throw new Error('no Songs tile'); tapNode(n); await waitUi(() => rowMore(), 15000, 1000); };
    await timed('the account', accountAt, (u) => has(u, 'Sign out'));
    await toSongs(); await timed('a song', rowMore, inSong);
    sh('cmd connectivity airplane-mode enable', { quiet: true }); await sleep(1500);
    try { await timed('a song, no connection', rowMore, inSong); } finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); }
  }
  // 3f5: the bar is carried anywhere by the finger and is the chip on the way; let go near home it is the bar, far away it is the chip at the top
  if (PARTS.includes('bar')) {
    const seen = (re) => dump()?.find((n) => re.test(label(n)));
    const BAR = /\. Open Now Playing$/, CHIP = /Hold for the song menu/; const ROW = /^(Song \d+$|Smack That|The Boy Is Mine|Everything Now)/;
    if (!seen(BAR)) {
      await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
      tapNode(n); await sleep(1500); const r = await waitUi((u) => find(u, ROW, { minY: 500 }), 15000, 1000); tapNode(find(r, ROW, { minY: 500 })); await sleep(3500);
    }
    const b = seen(BAR), x = 330, y = b.cy;
    // one shell for the whole pull: a call per step would take half a second each
    const pull = (pts, up) => sh([`input motionevent DOWN ${x} ${y}`, ...pts.map(([dx, dy]) => `input motionevent MOVE ${x + dx} ${y + dy}`), ...(up ? [`input motionevent UP ${x + pts.at(-1)[0]} ${y + pts.at(-1)[1]}`] : [])].join('; '));
    pull([[0, -40], [10, -90], [30, -220], [40, -300]]); await sleep(400); S('bar-half');
    sh([[120, -500], [260, -900]].map(([dx, dy]) => `input motionevent MOVE ${x + dx} ${y + dy}`).join('; ')); await sleep(400); S('bar-carried');
    sh([[60, -300], [10, -60], [4, -20]].map(([dx, dy]) => `input motionevent MOVE ${x + dx} ${y + dy}`).join('; ')); await sleep(500); sh(`input motionevent UP ${x + 4} ${y - 20}`); await sleep(1300); S('bar-home');
    const h = seen(BAR); check('3f5 carried home it is the bar again', !!h && Math.abs(h.cy - y) < 6 && !seen(CHIP));
    // how even it is under the finger: five slow circles' worth of pulls, frames counted by Android itself
    sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true });
    for (let i = 0; i < 5; i++) { sh(`input swipe ${x} ${y} ${x + 60} ${y - 330} 900`); await sleep(900); if (seen(CHIP)) break; }
    const g = sh(`dumpsys gfxinfo ${PKG}`, { quiet: true }), num = (re) => Number(g.match(re)?.[1] ?? NaN);
    console.log(`bar drag: ${num(/Total frames rendered: (\d+)/)} frames, janky ${g.match(/Janky frames: \d+ \(([\d.]+%)\)/)?.[1]}, 50th ${num(/50th percentile: (\d+)ms/)} ms, 90th ${num(/90th percentile: (\d+)ms/)} ms, 95th ${num(/95th percentile: (\d+)ms/)} ms`);
    if (!seen(CHIP)) { sh(`input swipe ${x} ${y} ${x + 160} ${y - 900} 700`); }
    await sleep(1500); S('bar-chip'); const c = seen(CHIP); check('3f5 let go far away it is the chip at the top', !!c && c.cy < 420 && !seen(BAR), c ? `at ${c.cx},${c.cy}` : 'no chip');
  }
  // 3f5, the hard cases: a name far too long for the bar and for the chip, and no connection at all while it is carried
  if (PARTS.includes('barhard')) {
    const BAR = /\. Open Now Playing$/, LONGNAME = /^(Smack That|The Boy Is Mine|Everything Now)/, seen = (re) => dump()?.find((n) => re.test(label(n)));
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(1500); let row = null; for (let i = 0; i < 8 && !row; i++) { row = dump()?.find((x) => LONGNAME.test(label(x)) && x.cy > 500 && x.cy < 1800); if (!row) { sh('input swipe 540 1500 540 900 400'); await sleep(900); } }
    if (!row) throw new Error('no song with a long name'); tapNode(row); await sleep(3500);
    const b = seen(BAR); if (!b) throw new Error('no bar'); const x = 330, y = b.cy; S('barhard-bar');
    sh('cmd connectivity airplane-mode enable', { quiet: true }); await sleep(1500);
    try {
      sh([`input motionevent DOWN ${x} ${y}`, ...[[0, -60], [40, -300], [160, -700]].map(([dx, dy]) => `input motionevent MOVE ${x + dx} ${y + dy}`)].join('; ')); await sleep(400); S('barhard-carried');
      sh([[60, -300], [4, -20]].map(([dx, dy]) => `input motionevent MOVE ${x + dx} ${y + dy}`).join('; ')); await sleep(500); sh(`input motionevent UP ${x + 4} ${y - 20}`); await sleep(1300); S('barhard-home');
      const h = seen(BAR); check('3f5 long name, no connection: carried home it is the bar again', !!h && Math.abs(h.cy - y) < 6);
      // (as the easy case: on a machine that draws a few frames a second one pull can end before the bar has followed it, 30 Dec)
      for (let i = 0; i < 4 && !seen(/Hold for the song menu/); i++) { sh(`input swipe ${x} ${y} ${x + 160} ${y - 900} ${700 + i * 400}`); await sleep(1500); } S('barhard-chip');
      const c = seen(/Hold for the song menu/); check('3f5 long name, no connection: let go far away it is the chip', !!c && c.cy < 420 && !seen(BAR));
    } finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); }
  }
  // 3v2 (26 Dec): a menu goes with Back and with a tap outside it, only the menu goes, and that tap does nothing else (--parts shut)
  if (PARTS.includes('shut')) {
    const inSong = (u) => has(u, 'Play next') || has(u, 'Add to playlist'), rowMore = (u) => u?.find((n) => /^More (options )?for /.test(label(n)) && n.cy > 600 && n.cy < 1700);
    const playing = () => /state=PlaybackState \{state=(PLAYING\()?3/.test(sh('dumpsys media_session', { quiet: true }));
    const both = async (name, button, open, still, y = 230) => {
      for (const [how, go] of [['Back', () => key('KEYCODE_BACK')], ['a tap outside', () => tapAt(540, y)]]) {
        const u = await waitUi((x) => button(x), 15000, 1000), b = u && button(u); if (!b) { check(`3v2 ${name}: ${how} closes it`, false, `no button to open it; ${onScreen()}`); continue; }
        tapNode(b); const up = await waitUi((x) => open(x), 8000, 600); await sleep(600); const before = playing(); go(); await sleep(1300);
        const left = await waitUi((x) => still(x), 6000, 600), gone = !!left && !open(left);
        check(`3v2 ${name}: ${how} closes it, and only it`, !!up && gone && playing() === before, `${up ? 'opened' : 'never opened'}, ${gone ? 'gone' : 'still there or the page went'}, music ${before} -> ${playing()}`);
        if (!gone) { S(`shut-${name}`.replace(/\W+/g, '-')); key('KEYCODE_BACK'); await sleep(1300); }
      }
    };
    await tab('Library'); let n = null; for (let i = 0; i < 7 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    if (!n) throw new Error('no Songs tile'); tapNode(n); await sleep(3000);
    await both('the account menu', (u) => u?.find((x) => /^Account: /.test(label(x))), (u) => has(u, 'Sign out'), (u) => !!rowMore(u), 1800);   // (it hangs from the top: outside is below it, on a song)
    await both("a song's menu", rowMore, inSong, (u) => !!rowMore(u));
    const r = await waitUi((u) => rowMore(u), 15000, 1000); tapAt(500, rowMore(r).cy); await sleep(4000);
    const bar = dump()?.find((x) => /\. Open Now Playing$/.test(label(x))); if (!bar) throw new Error('no bar'); tapAt(330, bar.cy); await sleep(3000);
    sh('cmd media_session dispatch pause', { quiet: true }); await sleep(1200);   // (a moving page can't be read)
    const more = (u) => u?.find((x) => /^More options$/.test(label(x)));
    await both("the player's menu", more, inSong, (u) => !!more(u) && has(u, 'Close Now Playing'));
  }
  // 3f7 (24 Dec): a sheet pulled by its handle: a quick short flick closes it, a short slow pull and one carried back up do not
  if (PARTS.includes('pull')) {
    const HANDLE = /^(Drag to close|Close)$/, d = Number(sh('wm density', { quiet: true }).match(/(\d+)\s*$/)?.[1] ?? 420) / 160, px = (dp) => Math.round(dp * d);
    const handle = () => dump()?.find((n) => HANDLE.test(label(n)) && n.w > px(200) && n.h < px(60));
    const sheet = async (name, open) => {
      await open(); await sleep(1300); let h = handle(); check(`3f7 ${name}: opens with its handle`, !!h); if (!h) { S(`pull-${name}-none`); return; }
      const x = h.cx, y = h.cy;
      sh(`input swipe ${x} ${y} ${x} ${y + px(60)} 1000`); await sleep(1000); h = handle(); check(`3f7 ${name}: a short slow pull goes home`, !!h && Math.abs(h.cy - y) < 4, h ? `${h.cy - y} px off` : 'closed');
      sh([`input motionevent DOWN ${x} ${y}`, ...[20, 80, 160, 220].map((k) => `input motionevent MOVE ${x} ${y + px(k)}`)].join('; ')); await sleep(300); S(`pull-${name}`);
      sh([140, 60, 20].map((k) => `input motionevent MOVE ${x} ${y + px(k)}`).join('; ') + `; input motionevent UP ${x} ${y + px(20)}`); await sleep(1000);
      h = handle(); check(`3f7 ${name}: pulled far and carried back up it stays`, !!h && Math.abs(h.cy - y) < 4, h ? `${h.cy - y} px off` : 'closed');
      sh(`input swipe ${x} ${y} ${x} ${y + px(75)} 60`); await sleep(1100); check(`3f7 ${name}: a quick short flick closes it`, !handle());
      if (handle()) key('KEYCODE_BACK'); await sleep(700);
    };
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(3500); const more = dump()?.find((x) => /^More (options )?for /.test(label(x)) && x.cy > 600 && x.cy < 1700); if (!more) throw new Error('no song with a More');
    await sheet('song-menu', async () => tapNode(more));
    tapAt(500, more.cy); await sleep(4000); const bar = dump()?.find((x) => /\. Open Now Playing$/.test(label(x))); if (!bar) throw new Error('no bar'); tapAt(330, bar.cy); await sleep(3000);
    // (the song rests: a playing one may keep the screen moving, which then can't be read. The button was looked for once, not found and not said, and the sheet was blamed, 24 Dec)
    sh('cmd media_session dispatch pause', { quiet: true }); await sleep(1200);
    let m = null; for (let i = 0; i < 6 && !(m = dump()?.find((x) => /^More options$/.test(label(x)))); i++) await sleep(1500);
    if (!m) { S('pull-player-no-more'); throw new Error("no More options in Now Playing"); }
    await sheet('player-more', async () => tapNode(m));
  }
  // 3r9: the lists Android Auto asks for, through the app's own probe (there is no car here): each list's time, and taps while the lists change
  if (PARTS.includes('car')) {
    sh(`am force-stop ${PKG}`); sh('logcat -c', { quiet: true }); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity --ez browseprobe true`, { quiet: true });
    let log = ''; for (let i = 0; i < 40 && !/probe (done|failed)/.test(log); i++) { await sleep(2500); log = sh('logcat -d -s FLACieBrowse:* FLACieCar:*', { quiet: true }); }
    for (const l of log.split('\n').filter((x) => /timing|taps while|probe failed/.test(x))) console.log(l.replace(/^.*?FLACieBrowse: /, '  '));
    const slow = Number(log.match(/slowest (\d+) ms/)?.[1] ?? NaN), told = (log.match(/: changed /g) ?? []).length;
    console.log(`  lists the car was sent back to: ${told}`);
    check('3r9 the probe ran to its end', /probe done/.test(log)); check('3r9 no tap waits half a second while lists change', slow < 500, `slowest ${slow} ms`);
  }
  // 3u5: what the app costs, as numbers to compare two builds by: processor time a minute with Now Playing in sight, locked while it plays, locked
  // and paused; memory after a round of the tabs; what keeps the phone awake once it is paused
  if (PARTS.includes('energy')) {
    const pid = () => sh(`pidof ${PKG}`, { quiet: true }).trim().split(' ')[0];
    const ticks = () => { const f = sh(`cat /proc/${pid()}/stat`, { quiet: true }).replace(/^.*\) /s, '').split(' '); return Number(f[11]) + Number(f[12]); };   // user + system, 100 a second
    const cost = async (name, secs = 60) => { const a = ticks(), t = Date.now(); await sleep(secs * 1000); const ms = (ticks() - a) * 10 / ((Date.now() - t) / 60000); console.log(`  cpu ${name}: ${Math.round(ms)} ms a minute`); return ms; };
    const mem = (name) => { const m = sh(`dumpsys meminfo ${PKG}`, { quiet: true }), k = (re) => Math.round(Number(m.match(re)?.[1] ?? NaN) / 1024); console.log(`  memory ${name}: ${k(/TOTAL PSS:\s+(\d+)/)} MB, Java ${k(/Java Heap:\s+(\d+)/)}, native ${k(/Native Heap:\s+(\d+)/)}, graphics ${k(/Graphics:\s+(\d+)/)}`); };
    const awake = () => (sh('dumpsys power', { quiet: true }).match(/^\s+\w*WAKE_LOCK.*$/gm) ?? []).filter((l) => /flacie|ExoPlayer|AudioMix/i.test(l)).map((l) => l.trim().slice(0, 90));
    const state = () => /state=(?:PlaybackState \{state=)?(?:PLAYING\()?3/.test(sh('dumpsys media_session', { quiet: true }));
    mem('at the start');
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(1500); const r = await waitUi((u) => find(u, /^Song \d+$/, { minY: 500 }), 15000, 1000); tapNode(find(r, /^Song \d+$/, { minY: 500 })); await sleep(3500);
    check('3u5 it plays', state());
    const b = dump()?.find((x) => /\. Open Now Playing$/.test(label(x))); if (b) tapNode(b); await sleep(4000); S('energy-np');
    await cost('Now Playing in sight');
    key('KEYCODE_SLEEP'); await sleep(6000); await cost('locked, playing'); console.log(`  still playing: ${state()}`);
    key('KEYCODE_MEDIA_PAUSE'); await sleep(3000); const byKey = !state(); if (!byKey) sh('cmd media_session dispatch pause', { quiet: true }); await sleep(12000); console.log(`  paused by the key: ${byKey}, paused now: ${!state()}, ${(sh('dumpsys media_session', { quiet: true }).match(/state=PlaybackState \{state=[^,]*/g) ?? []).join(' ')}`); const idle = await cost('locked, paused');
    const locks = awake(); console.log(`  kept awake by: ${locks.join(' | ') || 'nothing'}`);
    check('3u5 nothing keeps the phone awake once paused', locks.length === 0); check('3u5 locked and paused it rests', idle < 600, `${Math.round(idle)} ms a minute`);
    key('KEYCODE_WAKEUP'); await sleep(800); sh('wm dismiss-keyguard', { quiet: true }); await sleep(1500); key('KEYCODE_BACK'); await sleep(1500);
    for (let k = 0; k < 3; k++) for (const t of ['Home', 'Search', 'Library']) { await tab(t); sh('input swipe 540 1700 540 600 250'); await sleep(900); sh('input swipe 540 1700 540 600 250'); await sleep(900); }
    mem('after three rounds of the tabs');
  }
  // the smoke's own processor check (top, as it reads it) beside the kernel's count over whole minutes, to compare two builds with nothing else running
  if (PARTS.includes('npcpu')) {
    const pid = () => sh(`pidof ${PKG}`, { quiet: true }).trim().split(' ')[0];
    const ticks = () => { const f = sh(`cat /proc/${pid()}/stat`, { quiet: true }).replace(/^.*\) /s, '').split(' '); return Number(f[11]) + Number(f[12]); };
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(1500); const r = await waitUi((u) => find(u, /^Song \d+$/, { minY: 500 }), 15000, 1000); tapNode(find(r, /^Song \d+$/, { minY: 500 })); await sleep(3500);
    const b = dump()?.find((x) => /\. Open Now Playing$/.test(label(x))); if (b) tapNode(b); check('npcpu Now Playing is open', !!b); await sleep(20000); S('npcpu');
    const mins = []; for (let k = 0; k < 4; k++) { const a = ticks(), t = Date.now(); await sleep(30000); mins.push(Math.round((ticks() - a) * 1000 / (Date.now() - t))); }
    const top = []; for (let i = 0; i < 15; i++) { const t = sh('top -b -n 1 -o %CPU,ARGS', { quiet: true }).split('\n').find((l) => l.includes(PKG) && !l.includes(':')); if (t) top.push(Number(t.trim().split(/\s+/)[0]) || 0); await sleep(1000); }
    console.log(`  npcpu steady ${mins.join(', ')} % of a core; top ${[...top].sort((x, y) => x - y)[Math.floor(top.length / 2)]} % median of ${top.join(', ')}`);
    const rows = sh(`top -H -b -n 2 -d 10 -p ${pid()} -o %CPU,TID,CMD`, { quiet: true }).split('\n').map((l) => l.trim()).filter((l) => /^[\d.]+\s+\d+\s+\S/.test(l));
    console.log('  threads: ' + rows.slice(Math.floor(rows.length / 2)).sort((x, y) => parseFloat(y) - parseFloat(x)).slice(0, 7).join(' | '));
  }
  // the buttons of headphones, a car or a watch, with the screen on, off, and off for a while
  // 3h9: the audio test and Retro have tiles in Library, whole at this width (--parts library; the pictures are for the before and after)
  if (PARTS.includes('library')) {
    await tab('Library'); let u = dump(); for (let i = 0; i < 5 && !has(u, 'Browse'); i++) { sh('input swipe 540 1700 540 1100 500'); await sleep(1200); u = dump(); } S('library');
    const t = find(u, /^Audio test$/); check('3h9 Library has Audio test and Retro', !!t && has(u, 'Retro'));
    if (t) { tapNode(t); await sleep(2500); check('3h9 the tile opens the audio test', has(dump(), 'Audio test') && !has(dump(), 'Your library')); key('KEYCODE_BACK'); await sleep(1200); }
  }
  // 3t9: the iPod in Retro: the kept lists, the lyrics as the middle button's fourth stop (they come over the phone's own bridge)
  if (PARTS.includes('retro')) {
    await fetch(`${MOCK}/__lyrics?on=1`);
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(1500); const r = await waitUi((u) => find(u, /^Song \d+$/, { minY: 500 }), 15000, 1000); tapNode(find(r, /^Song \d+$/, { minY: 500 })); await sleep(5000);
    await tab('Home'); const b = accountAt(); tapAt(b.cx, b.cy); await sleep(1200); const go = find(dump(), /^Retro/); check('3t9 the profile menu has Retro', !!go); tapNode(go);
    // Android's own "Viewing full screen" note the first time, over the page
    const ok = await waitUi((u) => find(u, /^Got it$/), 40000, 2000); if (ok) tapNode(find(ok, /^Got it$/)); await sleep(9000); S('retro-1');
    check('3t9 Retro opens and the app stays awake', !has(dump(), "isn't responding"));
    // the big middle button of the iPod, three more presses to the lyrics (the look of it: retro-phone-web.mjs, no emulator)
    for (let k = 0; k < 3; k++) { tapAt(540, 1540); await sleep(1500); } S('retro-lyrics');
    key('KEYCODE_BACK'); await sleep(2500); check('3t9 Back comes back to the app', has(dump(), 'Library'));
  }
  if (PARTS.includes('keys')) {
    const st = () => Number(sh('dumpsys media_session', { quiet: true }).match(/package=app\.flacie[\s\S]*?state=PlaybackState \{state=[A-Z_]*\(?(\d)/)?.[1] ?? -1);
    await tab('Library'); let n = null; for (let i = 0; i < 6 && !n; i++) { n = dump()?.find((x) => /^Songs$/.test(label(x)) && x.cy > 300 && x.cy < 2050); if (!n) { sh('input swipe 540 1600 540 900 400'); await sleep(1100); } }
    tapNode(n); await sleep(1500); const r = await waitUi((u) => find(u, /^Song \d+$/, { minY: 500 }), 15000, 1000); tapNode(find(r, /^Song \d+$/, { minY: 500 })); await sleep(4000);
    const press = async (when, k, want) => {
      if (st() === want) { sh(`cmd media_session dispatch ${want === 3 ? 'pause' : 'play'}`, { quiet: true }); await sleep(2500); }
      const before = st(); sh('logcat -c', { quiet: true });
      // (with the screen off 'input keyevent' goes to the app's window, not where a real button goes: the media session's own dispatch is what a headset uses)
      sh(`cmd media_session dispatch ${k}`, { quiet: true }); let ms = 0; for (; ms < 6000 && st() !== want; ms += 500) await sleep(400);
      check(`keys ${when}: ${k}`, st() === want, `state ${before} -> ${st()}`);
      if (st() !== want) console.log(`    the mock answers: ${await fetch(`${MOCK}/System/Info/Public`).then((x) => x.ok, (e) => e.cause?.code ?? String(e))}; ${sh('dumpsys activity processes', { quiet: true }).match(/.*app\.flacie.*(?:fg|cch|prcp|svc|FGS).*/)?.[0]?.trim().slice(0, 150) ?? ''}\n` + sh('logcat -d -v time', { quiet: true }).split('\n').filter((l) => /MediaSession|FLACie(?!Cover|Gate)|blocked|firewall/i.test(l)).slice(-6).map((l) => '    ' + l.slice(0, 190)).join('\n'));
    };
    const all = async (when) => { for (const [k, w] of [['pause', 2], ['play', 3], ['play-pause', 2], ['headsethook', 3]]) await press(when, k, w); };
    await all('screen on'); key('KEYCODE_SLEEP'); await sleep(3000); await all('screen off'); await sleep(60000); await all('screen off a minute');
    key('KEYCODE_WAKEUP');
  }
} catch (e) { bad++; console.log('FAILED: ' + (e.stack ?? e)); S('failed'); }
console.log(bad ? `${bad} failed` : 'all passed');
process.exit(bad ? 1 : 0);
