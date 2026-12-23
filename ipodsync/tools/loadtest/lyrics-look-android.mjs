// The lyrics look and Song info on the phone (owner, 9 Dec): plays a song, opens Now Playing, then Lyrics (shot) and Info (shots, the details
// and then the visualisers further down). Started by run-android.ps1 -Driver lyrics-look-android.mjs (its sign-in is smoke-android.mjs's).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, has, find, label, tapNode, tapAt, typeText, key, shot, waitUi, mediaSession, openSongs } from './adbui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/lyrics-look');
setAdb(arg('adb', ''));
fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '60'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`); await fetch(`${MOCK}/__lyrics?on=1${process.argv.includes('--words') ? '&words=' + encodeURIComponent(DEVICE_MOCK) : process.argv.includes('--timing') ? '&web=' + encodeURIComponent(DEVICE_MOCK) : ''}`);

const results = [];
const check = (name, ok, info = '') => { results.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r[1]).length; console.log(`lyrics-look: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };

requireEmulator(); await requireMock(MOCK); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
sh(`pm revoke ${PKG} android.permission.READ_MEDIA_AUDIO`, { quiet: true });
sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });

// sign in (smoke-android.mjs's steps)
let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
if (!ui) { check('login screen', false); shot(path.join(SHOTS, '0-nologin.png')); done(); }
tapNode(find(ui, 'Sign in with Jellyfin'));
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
const field = ui?.find((n) => /EditText/.test(n.cls));
for (let i = 0; i < 4; i++) {
  tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
  for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
  typeText(DEVICE_MOCK); await sleep(1000);
  if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === DEVICE_MOCK)) break;
}
key('KEYCODE_BACK'); await sleep(800);
ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
tapNode(find(ui, 'Sign in with Quick Connect'));
check('signed in', !!await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500));
await sleep(5000);
{ const u = dump(); const g = u && find(u, 'Got it'); if (g) { tapNode(g); await sleep(800); } }

// a screen read now and then comes back empty on the emulator: read again until it has something
const dumpSure = async () => { for (let i = 0; i < 5; i++) { const u = dump(); if (u && u.length > 5) return u; await sleep(800); } return dump() || []; };
const tapNav = (name) => { const u = dump(); const n = u && u.find((x) => label(x).toLowerCase() === name.toLowerCase() && x.cy >= 2000); if (n) { tapNode(n); return true; } return false; };
const isNp = (u) => !!u && (has(u, 'Lyrics') || has(u, 'Up next') || u.some((x) => /Close Now Playing|Collapse|Close player/.test(label(x))));
const cover = (u) => u?.find((x) => /Open Now Playing\. Hold/.test(label(x)) || /Open Now Playing\. Hold/.test(x.desc || ''));
// the bar (its Next button at the bottom), and putting it away: a swipe off the screen (owner, 7 Dec: the ✕ became a swipe)
const hideBtn = (u) => u?.find((x) => label(x) === 'Next' && x.cy > 1500);
const swipeAway = (b) => sh(`input swipe 250 ${b.cy} 1000 ${b.cy} 140`);
async function playSong(nth) {
  tapNav('Library'); await sleep(1800);
  await openSongs();
  for (let i = 0; i < 10; i++) { const u = dump(); const rows = (u || []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1500); }
  for (let i = 0; i < 80; i++) { if (mediaSession().state === 3) break; await sleep(150); }
  await sleep(1500);
}

await playSong(0);
let u = await dumpSure();
const bar = hideBtn(u);
check('the bar shows', !!bar);
if (!bar) done();
tapAt(300, bar.cy); await sleep(2500);
u = await dumpSure();
check('Now Playing opens', isNp(u));
// --fold: turn the screen into an open fold once Now Playing is up (signing in at fold size needs other taps)
if (process.argv.includes('--fold')) { sh('wm size 1840x2208'); process.on('exit', () => { try { sh('wm size reset'); } catch { } }); await sleep(3000); }
const tab = (name) => (dump() || []).find((x) => label(x) === name);
let l = tab('Lyrics'); if (l) tapNode(l);
// the test songs move on every few seconds: shoot as soon as the lines are there, then pause so Song info holds still
const sung = (n) => n.some((x) => /city lights|heartbeat|almost home|night begin|good as this|never let it go/i.test(label(x)));
u = await waitUi(sung, 20000, 300);
shot(path.join(SHOTS, '1-lyrics.png'));
check('lyrics show', !!u && sung(u), (u ?? []).map(label).filter(Boolean).slice(0, 8).join(' | '));
// --words (3t1): the account's FLACie Web says when each word is sung; a line half sung is shot while the song plays (a tap on the line starts it again)
if (process.argv.includes('--words')) {
  await sleep(5000);
  for (const [n, re] of [['words', /^Nothing ever felt/], ['whole', /^Sing it loud/]]) {
    const at = (await waitUi((x) => x.some((e) => re.test(label(e))), 25000, 400) ?? []).find((x) => re.test(label(x)));   // (the words move on while it plays: waited for, not looked for once) if (!at) { check(`the line to tap (${n})`, false); continue; }
    tapNode(at); await sleep(700); shot(path.join(SHOTS, `1w-${n}.png`));
  }
  check('word times: shot', true);
}
{ const p = (dump() || []).find((x) => label(x) === 'Pause'); if (p) tapNode(p); await sleep(800); }
await sleep(1500); shot(path.join(SHOTS, '1b-lyrics-paused.png'));
// --timing (3z5): Lyrics early and Lyrics late stay where they are while the words scroll, 0.1 s a press, held they go on; at four sizes (--only fold,small: those), then the walk ends
if (process.argv.includes('--timing')) {
  const reset = () => { for (const c of ['wm size reset', 'wm density reset', 'settings put system font_scale 1.0']) sh(c, { quiet: true }); };
  process.on('exit', reset);
  const btn = (n, w) => n.find((x) => new RegExp(`^${w}`).test(x.desc || '') || new RegExp(`^${w}`).test(label(x)));
  const shown = (n) => label(n.find((x) => /^Shown .* s (later|earlier)$/.test(label(x))) ?? { text: '' });
  // out of the way until asked for in More (23 Dec), and gone again with its cross
  const openTiming = async () => {
    for (let k = 0; k < 3; k++) {
      let n = await dumpSure(); if (btn(n, 'Lyrics early')) return true;
      const more = n.filter((x) => /^More options/.test(label(x)) || /^More options/.test(x.desc || '')).pop(); if (!more) { await sleep(900); continue; }
      tapNode(more); n = await waitUi((x) => !!btn(x, 'Lyrics timing'), 5000, 600); const row = n && btn(n, 'Lyrics timing');
      if (row) { tapNode(row); await sleep(1400); } else { key('KEYCODE_BACK'); await sleep(900); }
    }
    return !!btn(await dumpSure(), 'Lyrics early');
  };
  check('no timing buttons until they are asked for', !btn(await dumpSure(), 'Lyrics early'));
  for (const [name, size, density, font] of [['usual', '1080x2400', 420, 1], ['small', '640x1136', 320, 1], ['small-big-text', '720x1280', 320, 1.3], ['fold', '1840x2208', 420, 1]].filter(([n]) => !process.argv.includes('--only') || process.argv[process.argv.indexOf('--only') + 1].split(',').includes(n))) {
    const [w, h] = size.split('x').map(Number);
    sh(`wm size ${size}`); sh(`wm density ${density}`); sh(`settings put system font_scale ${font}`); await sleep(3500);
    await openTiming();
    let n = await waitUi((x) => !!btn(x, 'Lyrics early'), 6000, 700);
    if (!n) { n = await dumpSure(); const t = n.find((x) => /^Lyrics$/.test(label(x))); if (t) { tapNode(t); n = await waitUi((x) => !!btn(x, 'Lyrics early'), 8000, 700); } }
    if (!n) { check(`${name}: the timing buttons are there`, false, (dump() || []).map(label).filter(Boolean).slice(0, 14).join(' | ')); shot(path.join(SHOTS, `t-${name}-none.png`)); continue; }
    { const r = btn(n, 'Reset'); if (r) { tapNode(r); await sleep(700); n = await dumpSure(); } }
    const early = btn(n, 'Lyrics early'), late = btn(n, 'Lyrics late'), words = n.filter((x) => sung([x]));
    check(`${name}: both buttons on the screen, words above them`, !!late && early.cy < h && late.cx < w && words.some((x) => x.cy < early.cy), `${words.length} lines`);
    if (!late) { shot(path.join(SHOTS, `t-${name}-none.png`)); continue; }
    const ys = [];
    for (const d of [-1, -1, 1, 1]) { const y = early.cy - Math.round(h * 0.12); sh(`input swipe ${early.cx} ${d < 0 ? y : y - Math.round(h * 0.18)} ${early.cx} ${d < 0 ? y - Math.round(h * 0.18) : y} 250`); await sleep(500); ys.push(btn(await dumpSure(), 'Lyrics early')?.cy); }
    check(`${name}: they stay put while the words scroll`, ys.every((y) => y === early.cy), `${early.cy}: ${ys.join(' ')}`);
    tapNode(early); await sleep(600); const one = shown(await dumpSure());
    const again = btn(await dumpSure(), 'Lyrics early'); check(`${name}: still under the finger once the shift is shown`, again?.cy === early.cy, `${early.cy} / ${again?.cy}`); tapNode(again); await sleep(600); const two = shown(await dumpSure());
    check(`${name}: a tenth of a second a press`, one === 'Shown 0.1 s later' && two === 'Shown 0.2 s later', `${one} / ${two}`);
    { const b = btn(await dumpSure(), 'Lyrics late'); sh(`input swipe ${b.cx} ${b.cy} ${b.cx} ${b.cy} 1600`); }
    await sleep(700); const held = shown(await dumpSure()); await sleep(900); const after = shown(await dumpSure());
    check(`${name}: held down it goes on, and stops when let go`, /^Shown (0\.[4-9]|[1-3](\.\d)?) s earlier$/.test(held) && held === after, `${held} / ${after}`);
    shot(path.join(SHOTS, `t-${name}.png`));
    { const r = btn(await dumpSure(), 'Reset'); if (r) tapNode(r); await sleep(700); check(`${name}: Reset`, !!r && shown(await dumpSure()) === ''); }
  }
  // the server puts the lines right: the nudge set by hand before that goes, once; one set afterwards stays
  reset(); await sleep(3500);
  const lyricsAgain = async () => {
    for (const w of [/^(Song )?info$/i, /^Lyrics$/]) { const t = (await dumpSure()).find((x) => w.test(label(x)) || w.test(x.desc || '')); if (t) tapNode(t); await sleep(1800); }
    return dumpSure();
  };
  await openTiming(); { const n = await waitUi((x) => !!btn(x, 'Lyrics early'), 8000, 700) ?? await lyricsAgain(); const b = btn(n, 'Lyrics early'); if (b) tapNode(b); await sleep(700); }
  const before = shown(await dumpSure());
  await fetch(`${MOCK}/__lyrics?on=1&moved=${Date.now()}`);
  let n = await lyricsAgain();
  check('put right by ear: the old nudge goes', before === 'Shown 0.1 s later' && shown(n) === '' && has(n, 'Lined up with this recording'), `${before} / ${shown(n)}`);
  shot(path.join(SHOTS, 't-lined-up.png'));
  { const b = btn(n, 'Lyrics late'); if (b) tapNode(b); await sleep(700); }
  n = await lyricsAgain();
  check('a nudge set afterwards stays', shown(n) === 'Shown 0.1 s earlier', shown(n));
  { const x = n.find((e) => /^Close lyrics timing/.test(e.desc || '') || /^Close lyrics timing/.test(label(e))); if (x) tapNode(x); await sleep(900); n = await dumpSure(); check('closed again, the words stay', !!x && !btn(n, 'Lyrics early') && sung(n)); shot(path.join(SHOTS, 't-closed.png')); }
  done();
}
// owner, 15 Dec (1l6, F): one row of buttons at the foot on every page, the one you are on lit
{ const n = dump() || []; check('the foot buttons show on the lyrics', [/^Lyrics/, /^Visual/, /^(Song )?info/i].every((w) => n.some((x) => w.test(label(x)) || w.test(x.desc || ''))), n.filter((x) => x.cy > 1500).map((x) => label(x) || x.desc).filter(Boolean).slice(0, 14).join(' | ')); }
// Song info: the ⓘ slot in the row under the controls
{ const n = (dump() || []).find((x) => /Song info|^Info$/i.test(label(x)) || /Song info|^Info$/i.test(x.desc || '')); if (n) tapNode(n); else tapAt(540, 2220); }
await sleep(3500);
u = await dumpSure();
check('Song info shows the song first', u.some((x) => /^Title$/i.test(label(x))) || u.some((x) => /lossless|quality/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 14).join(' | '));
shot(path.join(SHOTS, '2-info.png'));
for (let k = 0; k < 6; k++) { sh('input swipe 540 1350 540 550 400'); await sleep(700); }   // inside the panel (lower down is the seek bar)
await sleep(1500);
u = await dumpSure();
// owner, 10 Dec: the visualisers have their own button; Song info is the details alone
check('Song info has no graphs', !u.some((x) => /^Spectrum$/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 10).join(' | '));
shot(path.join(SHOTS, '2b-info-end.png'));
{ const n = (dump() || []).find((x) => /^Visualisers$|^Visuals$/i.test(label(x)) || /^Visualisers$/i.test(x.desc || '')); if (n) tapNode(n); }
await sleep(3000);
u = await dumpSure();
check('the Visualisers button shows the graphs', u.some((x) => /^(Breathing cover|Ribbons|Round bars|Spectrum|Curve|Wave)/i.test(label(x))), u.map(label).filter(Boolean).slice(0, 10).join(' | '));
shot(path.join(SHOTS, '3-visualisers.png'));
done();
