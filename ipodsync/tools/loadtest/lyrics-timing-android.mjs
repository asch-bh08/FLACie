// Lyrics timing on the phone (3z5, 23 Dec), against the mock only, in four parts, each its own walk:
//   node squad/test/check.mjs --walk "lyrics-timing-android.mjs --part usual" "lyrics-timing-android.mjs --part hard" "lyrics-timing-android.mjs --part sizes" "lyrics-timing-android.mjs --part speed" --no-wait
// usual: away until asked for in More, in reach while the words scroll, 0.1 s a press, held it goes on; lines the server put right are followed. hard: no words, plain words, an
// error, no connection. sizes: six screens with very long lines. speed: opening and scrolling, on Android's own clocks (runs on an older app too, to compare).
// --part speed --beside b149.110: that released beta and this build on the same emulator, in turns (old, new, old, new), so the numbers can be set side by side.
// Where the words are is read from the song: a tap on a line starts it there, and the media session says at which moment.
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, label, tapNode, tapAt, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';
import { releasedApk } from './released-apk.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/lyrics-timing'), PART = arg('part', 'usual');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
// each build in a run of its own: this walk again, with that build put on the emulator first
if (PART === 'speed' && arg('beside', '') && !arg('apk', '')) {
  await releasedApk(arg('beside', ''));
  const built = fs.readdirSync('/tmp/apk').find((f) => f.endsWith('.apk')); let failed = 0;
  for (const [name, apk] of [['before', '/tmp/beside/old.apk'], ['after', `/tmp/apk/${built}`], ['before', '/tmp/beside/old.apk'], ['after', `/tmp/apk/${built}`]]) {
    const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2), '--apk', apk], { encoding: 'utf8', timeout: 900000, maxBuffer: 64 << 20 });
    for (const l of `${r.stdout}${r.stderr}`.split('\n').filter(Boolean)) console.log(l.startsWith('SPEED') ? `NUMBER ${name} ${l.slice(6)}` : l);
    // (the older app may miss what is new; only this build's answers count)
    if (name === 'after' && r.status !== 0) failed = 1;
  }
  process.exit(failed);
}
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '180', '--nopic', '0'], {   /* (without the songs that really exist: the phone asks LRCLIB itself, and found words for "a song without lyrics", 1 Jan) */ stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
/** What the server says from now on (mock.mjs, /__lyrics). */
const server = (how = '') => fetch(`${MOCK}/__lyrics?on=1&web=${encodeURIComponent(DEVICE_MOCK)}${how}`);
await fetch(`${MOCK}/__profile?name=fast`); await server(PART === 'sizes' ? '&long=1' : PART === 'speed' ? '&many=1' : '');

const results = [], check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const done = () => { const f = results.filter((r) => !r).length; console.log(`lyrics-timing ${PART}: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const pic = (n) => shot(path.join(SHOTS, `${n}.png`)), said = (n) => (n || []).map(label).filter(Boolean).slice(0, 25).join(' | ');
// a screen read now and then comes back empty on the emulator: read again until it has something
const look = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return []; };
const at = (n, re) => (n || []).filter((x) => (re.test(x.text) || re.test(x.desc)) && x.w > 4 && x.h > 4).pop();
// a button and the word in it can both carry the name: the button is the larger (the word alone, 13 dp high, was measured as the button, 24 Dec)
const whole1 = (n, re) => (n || []).filter((x) => (re.test(x.text) || re.test(x.desc)) && x.w > 4 && x.h > 4).sort((a, b) => a.w * a.h - b.w * b.h).pop();
const LINED = /^Lined up with this recording$/, LINE = /city lights|heartbeat|almost home|night begin|good as this|never let it go|burning bright|in my head|neon sky|starts again|Supercali/i;
const EARLY = /^Lyrics early/, LATE = /^Lyrics late/, CLOSE = /^Close lyrics timing/, RESET = /^Reset/, ROW = /^Lyrics timing/, MORE = /^More( options)?$/, NONE = /^No lyrics for this song/;
const shown = (n) => label(at(n, /^Shown .* s (later|earlier)$/) ?? { text: '' });
const pause = async () => { for (let i = 0; i < 5 && mediaSession().state === 3; i++) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } };
const isNp = (n) => !!at(n, /^(Close Now Playing|Collapse|Close player)$/);
/** Now Playing, from wherever the app is; the song paused, or the screen reader finds nothing. */
const openPlayer = async () => { for (let i = 0; i < 8; i++) { await pause(); const n = await look(); if (isNp(n)) return n; if (at(n, /^Drag to close$/)) { key('KEYCODE_BACK'); await sleep(1200); continue; } const c = at(n, /Open Now Playing/), g = at(n, /^(Got it|Done)$/); if (c) tapAt(c.x1 + Math.round(c.w * .2), c.cy); else if (g) tapNode(g);   /* on its cover: the DJ's button stands in the middle of the bar, and its sheet opened (23 Dec) */ await sleep(2500); } pic('no-player'); console.log('on the screen:', said(await look())); throw new Error('Now Playing did not open'); };
const wordsOn = (n) => (n || []).some((x) => LINE.test(label(x)) && x.h > 20) || !!at(n, NONE);
const openWords = async () => { for (let i = 0; i < 6; i++) { const n = await openPlayer(); if (wordsOn(n)) return n; const l = at(n, /^Lyrics$/) ?? await inMenu(/^Lyrics$/); if (l) tapNode(l);   /* no room for the row of buttons: Lyrics is in More then */ const w = await waitUi(wordsOn, 9000, 700); if (w) return w; } pic('no-words'); console.log('on the screen:', said(await look())); throw new Error('the lyrics did not open'); };
/** Off the lyrics and on them again: the page asks the server anew. */
const again = async () => { const l = at(await look(), /^(Song )?info$/i); if (l) tapNode(l); await sleep(1800); await openWords(); await sleep(2500); return look(); };
const songMenu = async () => { for (let i = 0; i < 4; i++) { const u = await look(), m = at(u, MORE); if (inOptions(u)) return u;   /* already a step further in: the heading "More" there was taken for the button (27 Dec) */ if (at(u, /^(Go to artist|Add to queue)$/)) return u;   /* it opened after all, slowly: a second press closed it (23 Dec) */ if (!m && wordsOn(u)) { const w = Math.max(...u.map((x) => x.x2)), h = Math.max(...u.map((x) => x.y2));
  /* on its side Back leaves the player, and More is always beside the words (24 Dec) */ if (w <= h) key('KEYCODE_BACK'); await sleep(1500); continue; }   /* the shortest screens: More is beside the heart, on the cover's page */ if (m) { tapNode(m); const n = await waitUi((x) => inOptions(x) || !!at(x, /^(Go to artist|Add to queue)$/), 12000, 600);   /* (a slow press from before can have gone a step further in: 28 Dec) */ if (n) return n; } await sleep(900); } { const u = await look(); if (inOptions(u) || at(u, /^(Go to artist|Add to queue)$/)) return u; }   /* (it came after the last wait: 27 Dec) */ pic('no-menu'); throw new Error('More did not open: ' + said(await look())); };
const scrollMenu = async () => { const u = await look(), w = Math.max(...u.map((x) => x.x2)), h = Math.max(...u.map((x) => x.y2)); sh(`input swipe ${w >> 1} ${Math.round(h * .66)} ${w >> 1} ${Math.round(h * .36)} 400`); await sleep(1000); };   // (from .72, on its side with big text, it began on the row that stands still under the list, and nothing moved; 28 Dec)
/** The player's own rows are a step further in, under Player options (4n6). */
// (open already, or opened slowly: it has Back at its top. Speed can stand below the edge of the half-high sheet, so it is not what it is known by: 27 Dec)
const inOptions = (x) => !!at(x, /^Drag to close$/) && !!at(x, /^Back$/) && !!at(x, /^(Up next|Volume|Speed|Sleep timer|Lyrics timing)/);
const menu = async () => { for (let i = 0; i < 3; i++) { const u = await look(); if (inOptions(u)) return u; let o = at(await songMenu(), /^Player options/); for (let k = 0; k < 4 && !o; k++) { await scrollMenu(); o = at(await look(), /^Player options/); } if (o) { tapNode(o); const n = await waitUi(inOptions, 9000, 600); if (n) return n; } await sleep(900); } pic('no-options'); throw new Error('Player options did not open: ' + said(await look())); };
/** A row of More: the sheet opens at half the height, and on a small phone the row can stand below its edge (24 Dec). */
const inMenu = async (re) => { let u = await menu(); for (let i = 0; i < 6; i++) { const r = at(u, re); if (r) return r; const w = Math.max(...u.map((x) => x.x2)), h = Math.max(...u.map((x) => x.y2)); sh(`input swipe ${w >> 1} ${Math.round(h * .85)} ${w >> 1} ${Math.round(h * .5)} 400`); await sleep(1000); u = await look(); } return null; };
const openTiming = async () => { for (let i = 0; i < 3; i++) { if (at(await look(), CLOSE)) return true; const r = await inMenu(ROW); if (r) { tapNode(r); if (await waitUi((x) => !!at(x, CLOSE), 9000, 600)) return true; } else { key('KEYCODE_BACK'); await sleep(900); } } return false; };
/** The next song, with the server saying [how] about it. */
/** Every step of the menu closed: Back goes one step at a time, and what was left open stood over the page for the rest of the walk (27 Dec). */
const shut = async () => { for (let i = 0; i < 4; i++) { const u = await look(); if (!at(u, /^Drag to close$/)) return; key('KEYCODE_BACK'); /* (the next Back only when this one has been seen: on a slow machine the sheet was still sliding away, and one Back too many closed the words, 30 Dec) */ for (let k = 0; k < 6; k++) { await sleep(900); if (said(await look()) !== said(u)) break; } } };   // (it called itself here instead of pressing Back, and the walk stood still until its time was up, 27 Dec)
const nextSong = async (how) => { await shut(); await server(how); key('KEYCODE_MEDIA_NEXT'); await sleep(2500); await pause(); await sleep(800); };
/** A tap on a line: at which moment of the song it is. */
const lineAt = async (re) => {
  let last = '';
  // the song is long past the line when a slow emulator took its time: back to the song's start, where the line is in sight (26 Dec)
  if (/Hold on/.test(re.source) && mediaSession().position > 9000) { key('KEYCODE_MEDIA_PREVIOUS'); await sleep(1500); await pause(); await sleep(1200); }
  for (let i = 0; i < 9; i++) {
    const n = await look(), h = Math.max(...n.map((x) => x.y2)), l = n.find((x) => re.test(label(x)) && x.cy > h * .12 && x.cy < h * .5 && x.h > 40);
    if (l) { await sleep(700); const m = (await look()).find((x) => label(x) === label(l)); if (!m || Math.abs(m.cy - l.cy) > 4) continue;   /* the lines were still on their way: the one above was pressed (23 Dec) */ tapNode(m); await sleep(1500); await pause(); await sleep(500); return mediaSession().position; }
    // the lowest line in sight is pressed: the song goes there and the page with it. (A swipe only: by the time a slow emulator was read, the words had gone back to the line being sung, 24 Dec)
    const low = i < 5 && n.filter((x) => LINE.test(label(x)) && x.cy > h * .12 && x.cy < h * .5 && x.h > 40).sort((x, y) => y.cy - x.cy)[0];
    if (low && label(low) !== last) { last = label(low); tapNode(low); await sleep(1500); await pause(); await sleep(700); continue; }
    const [a, b] = i < 5 ? [.45, .28] : [.28, .45]; sh(`input swipe 400 ${Math.round(h * a)} 400 ${Math.round(h * b)} 300`); await sleep(900);
  }
  return `no such line: ${said(await look())}`;
};
const near = (ms, want) => typeof ms === 'number' && Math.abs(ms - want) <= 60;

requireEmulator(); await requireMock(MOCK);
if (arg('apk', '')) { const adb = arg('adb', 'adb'); try { execFileSync(adb, ['uninstall', PKG]); } catch { } execFileSync(adb, ['install', '-r', arg('apk', '')]); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000); }
if (PART === 'speed') for (const s of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh(`settings put global ${s} 1`);   // as on a phone: with its motion and blur
await signIn(DEVICE_MOCK); await sleep(5000);
for (let i = 0; i < 4; i++) { const g = at(await look(), /^Got it$/); if (!g) break; tapNode(g); await sleep(900); }
{ const l = (await look()).find((x) => /^library$/i.test(label(x)) && x.cy >= 1900); if (l) tapNode(l); await sleep(2000); await openSongs();
  const s = (await waitUi((n) => n.some((x) => /^Song \d+$/.test(label(x)) && x.cy > 600 && x.cy < 1850), 20000, 1200))?.find((x) => /^Song \d+$/.test(label(x)) && x.cy > 600 && x.cy < 1850); if (!s) throw new Error('no songs: ' + said(await look()));
  tapAt(400, s.cy); for (let i = 0; i < 60 && mediaSession().state !== 3; i++) await sleep(300); await sleep(1500); await pause(); }
await openPlayer(); { const u = await look(), t = at(u, /^Swipe sideways for/), ok = t && u.find((x) => label(x) === 'OK' && Math.abs(x.cy - t.cy) < 120); if (ok) { tapNode(ok); await sleep(900); } }

if (PART === 'usual') {
  let n = await openWords(); pic('words'); check('no timing buttons until they are asked for', !at(n, EARLY) && !at(n, CLOSE));
  check('More has Lyrics timing, and it opens the buttons', await openTiming()); await sleep(700); n = await look(); pic('timing');
  const early = at(n, EARLY), late = at(n, LATE), H = Math.max(...n.map((x) => x.y2)), ys = [];
  check('early, late and the cross are there, words above them', !!early && !!late && !!at(n, CLOSE) && n.some((x) => LINE.test(label(x)) && x.cy < early.cy), said(n)); if (!early || !late) done();
  for (const d of [-1, -1, 1, 1]) { const y = early.cy - Math.round(H * .08), z = y - Math.round(H * .18); sh(`input swipe 400 ${d < 0 ? y : z} 400 ${d < 0 ? z : y} 250`); await sleep(700); let y1; for (let i = 0; i < 4 && y1 === undefined; i++) y1 = at(await look(), EARLY)?.cy; ys.push(y1); }   // (read again when a look came without it: the words were still sliding, 30 Dec)
  pic('scrolled');
  check('they stay put while the words scroll', ys.every((y) => y === early.cy), `${early.cy}: ${ys.join(' ')}`);
  tapNode(early); await sleep(700); n = await look(); const one = shown(n); check('still under the finger once the shift is shown', at(n, EARLY)?.cy === early.cy, `${early.cy} / ${at(n, EARLY)?.cy}`); tapNode(early); let two = ''; for (let i = 0; i < 6 && two !== 'Shown 0.2 s later'; i++) { await sleep(700); two = shown(await look()) || two; } pic('nudged');
  check('a tenth of a second a press', one === 'Shown 0.1 s later' && two === 'Shown 0.2 s later', `${one} / ${two}`);
  { const ms = await lineAt(/^Hold on hold on/); check('the words moved with it: the line sung at 5.5 s starts at 5.7 s', near(ms, 5700), `${ms}`); }
  { const b = at(await look(), LATE); sh(`input swipe ${b.cx} ${b.cy} ${b.cx} ${b.cy} 4500`); /* (1.7 s was two steps on a machine that draws a frame a second: from 0.2 s later back to nothing moved, so nothing was shown, 24 Dec) */ await sleep(700); let held = ''; for (let i = 0; i < 8; i++) { const now = shown(await look()); if (now && now === held) break; held = now || held; await sleep(500); } /* (read until it says the same twice: one look came before the words were drawn, 30 Dec) */ await sleep(1000); const after = shown(await look()); check('held down it goes on, and stops when let go', /* three steps or more from 0.2 s later: one press is one. How many in this time is LyricsHeldButtonTest's: GitHub's emulator takes seconds for a frame (24 Dec) */ /^Shown \d\.\d s earlier$/.test(held) && held === after, `${held} / ${after}`); }
  { const v = await menu(); check('More says how far it is moved', v.some((x) => /^\d\.\d s earlier$/.test(label(x)) || /Lyrics timing.*\d\.\d s earlier/.test(label(x))), said(v)); pic('more'); /* Back goes to the song's menu first, then closes it (27 Dec) */ await shut(); }
  { const u = await look(), r = at(u, RESET); if (r) tapNode(r); await sleep(800); const v = await look(); check('Reset takes it back', !!r && shown(v) === '', r ? shown(v) : `no Reset: ${said(u)}`); }
  tapNode(at(await look(), EARLY)); await sleep(700); const before = shown(await look());
  await server(`&moved=${Date.now()}`); n = await again();
  /* the words kept on the phone are there first, the server's answer comes after them: seconds later on GitHub's emulator (24 Dec) */ for (let i = 0; i < 3 && !at(n, LINED); i++) n = await waitUi((x) => !!at(x, LINED), 12000, 700) || await again();
  check('put right by ear: the nudge from before goes, and it says so', before === 'Shown 0.1 s later' && shown(n) === '' && !!at(n, LINED), `${before} / ${shown(n)}`); pic('lined-up');
  { const ms = await lineAt(/^Hold on hold on/); check('every line 1.2 s later, as it was heard', near(ms, 6700), `${ms}`); }
  // (the press is seen to land first, and the page opened again gets the time a slow emulator needs: it was read before it stood there, 24 Dec)
  { const late = /^Shown 0\.1 s earlier$/; tapNode(at(await look(), LATE)); const set = await waitUi((x) => !!at(x, late), 8000, 600); n = await again(); if (!at(n, late)) n = await waitUi((x) => !!at(x, late), 12000, 700) || await look(); check('a nudge set afterwards stays', !!set && !!at(n, late), `${set ? 'set' : 'the press did not land'}, then "${shown(n)}": ${said(n)}`); }
  { const x = at(await look(), CLOSE); if (x) tapNode(x); await sleep(900); n = await look(); check('the cross closes it, the words stay', !!x && !at(n, EARLY) && wordsOn(n)); pic('closed'); }
  // judged by an older rule: shown as it was, asked again by itself, and right without a touch once the server has heard it again
  await nextSong('&again=1'); n = await openWords(); check('another song: no timing buttons on it', !at(n, CLOSE)); await sleep(2500); { const ms = await lineAt(/^Hold on hold on/), asked = (await (await fetch(`${MOCK}/__lyrics?stats=1`)).json()).asked; check('a song being heard again shows its old times until then', near(ms, 5500) && asked > 0, `${ms}, asked ${asked} times`); }
  await server(`&moved=${Date.now()}`); { let a = 0; for (let i = 0; i < 60 && a < 1; i++) { await sleep(1000); a = (await (await fetch(`${MOCK}/__lyrics?stats=1`)).json()).asked; } await sleep(1500); let ms = await lineAt(/^Hold on hold on/); if (!near(ms, 6700)) ms = await lineAt(/^Hold on hold on/);   /* (the lines moved between the look and the press, so the one above was pressed, 26 Dec) */ check('heard again: the open page moves its lines by itself', near(ms, 6700), `${ms}, asked again ${a} times`); }
  await nextSong(`&fit=1&moved=${Date.now()}`); await openWords(); await sleep(2500); { const a = await lineAt(/^Hold on hold on/), b = await lineAt(/^Sing it loud/); check('stretch by stretch: 0.7 s later at the start, 2.6 s after the break', near(a, 6200) && near(b, 15600), `${a} and ${b}`); }
  await nextSong('&wrong=1'); await openWords(); await sleep(2500); await again(); { const v = await menu(); check('a song that follows none of its lines: plain words, and no Lyrics timing in More', !at(v, ROW), said(v)); key('KEYCODE_BACK'); }
  done();
}

if (PART === 'hard') {
  // kept for later without a connection: this song's words, put right by ear
  await server(`&moved=${Date.now()}`); await openWords(); await sleep(2500);
  await nextSong('&plain=1&slow=1'); { const r = at(await menu(), ROW); if (r) tapNode(r); await sleep(1500); await fetch(`${MOCK}/__lyrics?come=1`); await waitUi((x) => !!at(x, CLOSE) && wordsOn(x), 20000, 800); if (!r) console.log('no Lyrics timing in More while the words are on their way'); }
  check('asked for before the words were read: the page says there is nothing to move', !!at(await look(), /^These words have no times to move$/) && !at(await look(), EARLY), said(await look())); pic('plain');
  { const x = at(await look(), CLOSE); if (x) tapNode(x); await sleep(1000); const n = await look(); check('its cross closes it', !at(n, CLOSE) && wordsOn(n)); const v = await menu(); check('words without times: no Lyrics timing in More', !at(v, ROW), said(v)); await shut(); }
  await nextSong('&none=1'); { const n = await openWords(); check('a song without lyrics says so', !!at(n, NONE), said(n)); pic('none'); const v = await menu(); check('no lyrics: no Lyrics timing in More', !at(v, ROW), said(v)); await shut(); }
  const comeBack = async () => { for (let i = 0; i < 8; i++) { const n = await again(); if (n.some((x) => LINE.test(label(x)))) return true; await sleep(5000); } return false; };
  await nextSong('&down=1'); { const n = await openWords(); check('the server failing: no words, and the page stands', !!at(n, NONE) && isNp(n), said(n)); await server(); check('and once it works again they are there: "none" was not kept', await comeBack(), said(await look())); }
  sh('cmd connectivity airplane-mode enable', { quiet: true }); await sleep(3000);
  try {
    key('KEYCODE_MEDIA_NEXT'); await sleep(3000); await pause(); const n = await openWords(); console.log('no connection, a song never looked at:', said(n)); pic('offline-new'); check('no connection, a song never looked at: the page stands', isNp(n));
    sh(`am force-stop ${PKG}`); await sleep(1000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000); await openPlayer();   // so only what is kept on the phone is left
    for (let i = 0; i < 8 && !at(await look(), /^Song 1$/); i++) { key('KEYCODE_MEDIA_PREVIOUS'); await sleep(1500); await pause(); }   /* to the song whose words were kept, not past it: another song stands before it (23 Dec) */ await pause(); const w = await openWords(); await sleep(1500);
    if (!w.some((x) => LINE.test(label(x)))) console.log('on the screen:', said(await look()));
    check('no connection: the kept words open with their buttons', await openTiming() && !!at(await look(), EARLY), said(await look())); check('and where they were heard to be', !!at(await look(), /^Lined up with this recording$/)); pic('offline-kept');
    { const b = at(await look(), EARLY); if (b) tapNode(b); await sleep(800); check('and they can be moved', shown(await look()) === 'Shown 0.1 s later'); }
  } finally { sh('cmd connectivity airplane-mode disable', { quiet: true }); }
  await sleep(6000); for (let i = 0; i < 4; i++) { key('KEYCODE_MEDIA_NEXT'); await sleep(1800); } await pause(); await openWords(); check('the connection back: the song looked at without one has its words', await comeBack(), said(await look()));
  done();
}

if (PART === 'sizes') {
  const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); }; process.on('exit', reset);
  for (const [name, size, density, font] of [['412 dp', '1080x2400', 420, '1.0'], ['320 dp', '640x1136', 320, '1.0'], ['320 dp, text 1.3', '640x1136', 320, '1.3'], ['a tablet, 720 dp', '1080x2400', 240, '1.0'], ['on its side', '2400x1080', 420, '1.0'], ['small on its side, text 1.3', '1280x720', 320, '1.3']]) {
    // FLACie closed first: GitHub's emulator stops by itself when the screen changes size under a running page (23 Dec, and this walk hung there twice)
    sh(`am force-stop ${PKG}`); sh(`settings put system font_scale ${font}`); sh(`wm size ${size}`); sh(`wm density ${density}`); await sleep(4000); sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); await sleep(9000);
    const px = density / 160, file = name.replace(/\W+/g, '-'); let n;
    try { n = await openWords(); } catch (e) { check(`${name}: the lyrics open`, false, e.message); continue; }
    const w = Math.max(...n.map((x) => x.x2)), h = Math.max(...n.map((x) => x.y2)), lines = n.filter((x) => LINE.test(label(x))); pic(`${file}-words`);
    check(`${name}: very long lines stay inside the screen`, lines.length > 0 && lines.every((x) => x.x1 >= 0 && x.x2 <= w && x.w > 100 * px), lines.map((x) => `${x.x1}-${x.x2}`).join(' ') + ` of ${w}`);
    if (/side/.test(name)) { const t = at(n, /^Song \d+/), m = at(n, MORE); check(`${name}: the song's title and More stand beside the words`, !!t && !!m && t.y1 >= 0 && m.x2 <= w && m.y2 <= h, said(n)); }
    if (!await openTiming()) { check(`${name}: the timing opens`, false, said(await look())); pic(`${file}-none`); continue; }
    const whole = async (when, res) => { const u = await look(), b = res.map((r) => whole1(u, r)); let bad = ''; res.forEach((r, i) => { if (!b[i]) bad += ` ${r} missing`; else if (b[i].w < 40 * px || b[i].h < 40 * px || b[i].x2 > w || b[i].y2 > h) bad += ` ${label(b[i]).slice(0, 14)} ${b[i].x1},${b[i].y1}-${b[i].x2},${b[i].y2}`; });
      for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i] && b[j] && b[i].x1 < b[j].x2 && b[j].x1 < b[i].x2 && b[i].y1 < b[j].y2 && b[j].y1 < b[i].y2) bad += ` ${label(b[i]).slice(0, 12)} over ${label(b[j]).slice(0, 12)}`;
      const top = Math.min(...b.filter(Boolean).map((x) => x.y1)), seen = u.filter((x) => LINE.test(label(x)) && x.y1 < top - 20 * px);
      check(`${name}, ${when}: every button whole and on its own, words above them`, !bad && seen.length > 0, bad || b.map((x) => `${Math.round(x.w / px)}x${Math.round(x.h / px)}`).join(' ') + ` dp, ${seen.length} lines`); pic(`${file}-${when}`); };
    { const r = at(await look(), RESET); if (r) { tapNode(r); await sleep(800); } } await whole('opened', [EARLY, LATE, CLOSE]);
    { const b = at(await look(), EARLY), y = b?.cy; if (b) tapNode(b); await sleep(800); await whole('moved', [EARLY, LATE, CLOSE, RESET]); check(`${name}: early stays under the finger`, at(await look(), EARLY)?.cy === y, `${y} / ${at(await look(), EARLY)?.cy}`); }
    { const x = at(await look(), CLOSE); if (x) tapNode(x); await sleep(900); check(`${name}: closed`, !at(await look(), CLOSE)); }
  }
  sh(`am force-stop ${PKG}`); done();
}

if (PART === 'speed') {
  // [app]: the app's own work on a frame. The whole frame is drawn by the emulator's processor (two seconds at GitHub, in every build), so only [app] says anything there (27 Dec)
  const table = () => sh(`dumpsys gfxinfo ${PKG} framestats`, { quiet: true }).split('---PROFILEDATA---').flatMap((part) => { const l = part.trim().split('\n').map((x) => x.trim()), h = l[0].split(','), a = h.indexOf('IntendedVsync'), b = h.indexOf('FrameCompleted'), i = h.indexOf('HandleInputStart'), q = h.indexOf('SyncQueued'); return b < 0 ? [] : l.slice(1).map((r) => r.split(',')).map((c) => ({ at: Number(c[b]) / 1e6, took: (c[b] - c[a]) / 1e6, app: (c[q] - c[i]) / 1e6 })).filter((x) => x.at > 0 && x.at < 1e15 && x.took > 0 && x.took < 5000); }).sort((x, y) => x.at - y.at);
  const clear = () => { sh('logcat -b events -c', { quiet: true }); sh(`dumpsys gfxinfo ${PKG} reset`, { quiet: true }); }, touched = () => Number(/(\d+\.\d+).*input_interaction/.exec(sh('logcat -d -b events -v monotonic', { quiet: true }).split('\n').find((l) => /input_interaction/.test(l)) ?? '')?.[1] ?? NaN) * 1000;
  const mid = (l, k = .5) => Math.round([...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * k))]);
  const tenth = (l, k = .5) => mid(l.map((x) => x * 10), k) / 10;
  await openWords(); const slot = at(await look(), /^Lyrics$/), H = Math.max(...(await look()).map((x) => x.y2)); if (!slot) throw new Error('no Lyrics button'); pic('words');
  const first = [], still = [], work = []; tapNode(slot); await sleep(1500);
  for (let i = 0; i < 11; i++) { tapAt(540, 20); await sleep(400);   /* Android writes a touch down only when it goes to another window than the last one: the status bar first */ clear(); tapNode(slot); await sleep(1700); const t = touched(), f = table().filter((x) => x.at > t && x.at < t + 1600); if (f.length) { first.push(Math.round(f[0].at - t)); still.push(Math.max(...f.map((x) => x.took))); work.push(f.reduce((n, x) => n + x.app, 0)); } tapNode(slot); await sleep(1300); }
  check('opening was measured', first.length >= 8, `${first.length} times`); console.log(`SPEED opening the lyrics: first answer ${mid(first)} ms (${first.join(', ')}), slowest frame ${mid(still)} ms, the app's own work on all of it ${mid(work)} ms (${work.map(Math.round).join(', ')})`);
  const scroll = async (what) => { const took = [], work = []; for (let i = 0; i < 12; i++) { const up = i % 6 < 3, y = Math.round(H * .45), z = Math.round(H * .2); clear(); sh(`input swipe 400 ${up ? y : z} 400 ${up ? z : y} 200`); await sleep(900); const t = table(); took.push(...t.map((x) => x.took)); work.push(...t.map((x) => x.app)); } check(`${what}: scrolling was measured`, took.length > 20, `${took.length} frames`); console.log(`SPEED scrolling, ${what}: frame ${mid(took)} ms, nine in ten under ${mid(took, .9)} ms, ${took.length} frames, the app's own work on a frame ${tenth(work)} ms, nine in ten under ${tenth(work, .9)} ms`); };
  await openWords(); await scroll('the words alone');
  const v = await menu(), r = at(v, ROW); if (r) { const opened = []; key('KEYCODE_BACK'); await sleep(900);
    for (let i = 0; i < 6; i++) { const b = at(await menu(), ROW); tapAt(540, 20); await sleep(400); /* (the status bar first, as above: without it no touch was written down and nothing was measured, 24 Dec) */ clear(); tapNode(b); await sleep(1700); const t = touched(), f = table().filter((x) => x.at > t && x.at < t + 1600); if (f.length) opened.push(Math.round(f[0].at - t)); const x = at(await look(), CLOSE); if (x && i < 5) { tapNode(x); await sleep(900); } }
    console.log(`SPEED Lyrics timing from More: first answer ${mid(opened)} ms (${opened.join(', ')})`); check('the timing answers within 900 ms, on an emulator that draws without a graphics card', opened.length >= 4 && mid(opened) < 900, `${mid(opened)} ms`); await scroll('with the timing buttons'); }
  else console.log('an app without Lyrics timing in More: that part is left out');
  done();
}
