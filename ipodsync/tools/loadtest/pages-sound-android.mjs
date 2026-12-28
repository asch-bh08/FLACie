// Changing pages in Now Playing never touches the sound, on the phone (4j8, 24 Dec): Android's own books of the sound are read around every switch: no new
// player and no stop or start in its list of players, no more dropouts than on a page left alone, no seek, and the song exactly where the clock says it
// is. A song with timed lyrics and one with none, the EQ off and on.
//   node squad/test/check.mjs --walk "pages-sound-android.mjs"
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireEmulator, sh, sleep, setAdb, dump, find, label, tapNode, tapAt, key, shot, waitUi, mediaSession, openSongs, drag } from './adbui.mjs';
import { signIn } from './signin-ui.mjs';
import { requireMock } from './require-mock.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8296)), SHOTS = arg('shots', 'C:/wt/android-shots/pages-sound');
setAdb(arg('adb', '')); fs.mkdirSync(SHOTS, { recursive: true });
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, DEVICE_MOCK = `http://10.0.2.2:${PORT}`;
const mock = spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '127.0.0.1', '--items', '200', '--wavsec', '600'], { stdio: 'ignore', windowsHide: true });
process.on('exit', () => { try { mock.kill('SIGKILL'); } catch { } });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${MOCK}/System/Info/Public`)).ok) break; } catch { } await sleep(200); }
await fetch(`${MOCK}/__profile?name=fast`); await fetch(`${MOCK}/__reset`); await fetch(`${MOCK}/__lyrics?on=1`);

const results = [];
const check = (name, ok, info = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${info ? '  (' + info + ')' : ''}`); };
const done = () => { const f = results.filter((r) => !r).length; console.log(`pages-sound: ${results.length - f} passed, ${f} failed`); process.exit(f ? 1 : 0); };
const words = (u) => (u || []).map(label).filter(Boolean).slice(-25).join(' | ');
// the screen reader waits for a still screen, and these pages move while the song plays: paused for the reading
const read = async () => { const on = mediaSession().state === 3; if (on) { key('KEYCODE_MEDIA_PAUSE'); await sleep(900); } try { for (let i = 0; i < 5; i++) { const u = dump(); if (u?.length > 5) return u; await sleep(700); } return []; } finally { for (let i = 0; on && i < 4 && mediaSession().state !== 3; i++) { key('KEYCODE_MEDIA_PLAY'); for (let j = 0; j < 8 && mediaSession().state !== 3; j++) await sleep(250); } } };

requireEmulator(); await requireMock(MOCK);
try { await signIn(DEVICE_MOCK); check('signed in', true); } catch (e) { check('signed in', false, e.message); done(); }
await sleep(4000); { const g = find(dump() || [], 'Got it'); if (g) { tapNode(g); await sleep(800); } }
const pid = sh(`pidof ${PKG}`).trim().split(/\s+/)[0], uid = /userId=(\d+)|uid=(\d+)/.exec(sh(`dumpsys package ${PKG}`))?.slice(1).find(Boolean);

/** Android's books: what happened to this app's players, the dropouts on its track, and where the song is against the clock (ms). */
function books() {
  const audio = sh('dumpsys audio', { quiet: true, timeout: 30000 }), flinger = sh('dumpsys media.audio_flinger', { quiet: true, timeout: 30000 });
  const mine = [...audio.matchAll(/new player piid:(\d+) uid\/pid:(\d+)\/(\d+)|new AudioPlaybackConfiguration[^\n]*?piid:(\d+)[^\n]*?u\/pid:(\d+)\/(\d+)/g)].filter((m) => (m[3] ?? m[6]) === pid).map((m) => m[1] ?? m[4]);
  const list = [...audio.matchAll(/AudioPlaybackConfiguration piid:(\d+)[^\n]*?u\/pid:(\d+)\/(\d+)[^\n]*?state:(\w+)/g)].filter((m) => m[3] === pid).map((m) => `${m[1]}:${m[4]}`);
  const events = audio.split('\n').filter((l) => /player piid:\d+ (event|state):/.test(l) && list.some((p) => l.includes(`piid:${p.split(':')[0]} `)) && !/deviceId|device updated/i.test(l)).length;
  // the track's own line in the mixer: its last columns are the underruns
  const head = flinger.split('\n').find((l) => /Underruns/i.test(l) && /Client/.test(l)) || '';
  const drops = flinger.split('\n').filter((l) => new RegExp(`\\b${pid}\\b`).test(l) && /\s[AF]\s|yes/.test(l)).map((l) => l.trim());
  const s = sh('dumpsys media_session', { quiet: true, timeout: 30000 }), p = new RegExp(`package=${PKG}[\\s\\S]{0,2500}`).exec(s)?.[0] ?? '';
  const st = /state=(?:\w+\()?(\d+)\)?, position=(\d+)[^}]*?speed=([\d.]+), updated=(\d+)/.exec(p);
  return { list: [...new Set(list)].sort().join(), made: mine.length, events, head, drops, state: st ? +st[1] : null, zero: st ? +st[2] - +st[4] : NaN };   // (zero: song place minus clock, the same number for as long as nothing touched it)
}
/** The dropouts column of the app's own track ("... FrmRdy F Underruns Flushed BitPerfect ..."), in frames. */
const under = (b) => { const n = b.drops.map((l) => /\s[A-Z]\s+(\d+)\s+\d+\s+(?:true|false)/.exec(l)?.[1]).filter((x) => x != null); return n.length ? n.reduce((a, x) => a + +x, 0) : NaN; };   // (other lines name the app too: its effects, its buffers)

const FOOT = { Lyrics: /^Lyrics$/, Visualisers: /^Visual/, Info: /^(Song info|Info)$/, 'Up next': /^Up next/ };
async function openSong(nth) {
  const n = (dump() || []).find((x) => /^library$/i.test(label(x)) && x.cy >= 2000); if (n) tapNode(n); await sleep(1800); await openSongs();
  for (let i = 0; i < 10; i++) { const rows = (dump() || []).filter((x) => /^Song \d+$/.test(label(x)) && x.cy > 700 && x.cy < 1900); if (rows.length > nth) { tapAt(500, rows[nth].cy); break; } await sleep(1200); }
  for (let i = 0; i < 80 && mediaSession().state !== 3; i++) await sleep(150);
  await sleep(1500); const bar = (await read()).find((x) => label(x) === 'Next' && x.cy > 1500); if (!bar) { check('the bar shows', false, words(dump())); shot(path.join(SHOTS, 'no-bar.png')); done(); }
  tapAt(420, bar.cy); await waitUi((u) => !!u && u.some((x) => FOOT.Lyrics.test(label(x))), 10000, 700); await sleep(1500);
  const ok = find(await read(), 'OK'); if (ok && label(ok) === 'OK') { tapNode(ok); await sleep(600); }
}
async function round(name) {
  // where the buttons are on each page, read once with the song paused; then the real round, played through and never paused
  const at = {}; let u = await read();
  const spots = (v) => Object.fromEntries(Object.entries(FOOT).map(([k, r]) => [k, v.filter((x) => r.test(label(x)) && x.cy > 1500).sort((a, b) => b.cy - a.cy)[0]]).filter(([, x]) => x).map(([k, x]) => [k, [x.cx, x.cy]]));
  at.Cover = spots(u); const seen = Object.keys(at.Cover);
  if (!seen.includes('Lyrics') || !seen.includes('Visualisers')) { check(`${name}: the buttons of the pages`, false, words(u)); shot(path.join(SHOTS, 'no-buttons.png')); return; }
  for (const pg of seen) { const b = at.Cover[pg]; tapAt(...b); await sleep(1500); at[pg] = spots(await read()); shot(path.join(SHOTS, `${name.replace(/\W+/g, '-')}-${pg.replace(' ', '-')}.png`)); if (at[pg][pg]) tapAt(...at[pg][pg]); else key('KEYCODE_BACK'); await sleep(1300); }
  await sleep(2500);
  const quiet0 = books(); await sleep(6000); const quiet1 = books();
  check(`${name}: Android's books are readable`, quiet1.state === 3 && Number.isFinite(quiet1.zero) && Number.isFinite(under(quiet1)) && !!quiet1.list && quiet1.drops.length > 0, `${quiet1.list} state ${quiet1.state} track ${quiet1.drops[0]?.slice(0, 220)} [${quiet1.head.trim().slice(0, 220)}]`);
  const rest = under(quiet1) - under(quiet0), pages = ['Visualisers', 'Lyrics', 'Info', 'Lyrics', 'Up next', 'Visualisers', 'Info', 'Visualisers', 'Up next', 'Lyrics', 'Visualisers', 'Lyrics'].filter((p) => seen.includes(p));
  let from = 'Cover', b = quiet1; const bad = [], first = quiet1;
  for (const to of pages) {
    const spot = at[from]?.[to] ?? at.Cover[to]; tapAt(...spot); await sleep(1800); const now = books(), what = [];
    if (now.list !== b.list) what.push(`players ${b.list} > ${now.list}`); if (now.events !== b.events) what.push(`${now.events - b.events} stops or starts`);
    if (now.state !== 3) what.push(`state ${now.state}`); if (Math.abs(now.zero - b.zero) > 60) what.push(`moved ${now.zero - b.zero} ms`);
    if (what.length) bad.push(`${from} > ${to}: ${what.join(', ')}`); from = to; b = now;
  }
  check(`${name}: no switch between pages stops, restarts or moves the song`, !bad.length, bad.join(' ; ') || `${pages.length} switches, ${b.zero - first.zero} ms off the clock`);
  const drops = under(b) - under(first); check(`${name}: no dropouts that a page left alone does not have`, drops <= Math.max(1, rest * 6), `${drops} in ${pages.length} switches, ${rest} in 6 s left alone`);
  shot(path.join(SHOTS, `${name.replace(/\W+/g, '-')}-end.png`)); key('KEYCODE_BACK'); await sleep(1000);
}
await openSong(0); await round('timed lyrics');
await fetch(`${MOCK}/__lyrics?on=1&none=1`);
for (let i = 0; i < 4 && !(dump() || []).some((x) => /^library$/i.test(label(x)) && x.cy >= 2000); i++) { key('KEYCODE_BACK'); await sleep(1200); }
await openSong(2);
// the EQ: More, Equaliser, a preset
{ let u = await read(); const more = u.find((x) => /^More( options)?$/.test(label(x)) && x.cy > 900); if (more) { tapNode(more); await sleep(1500); } const own = (await read()).find((x) => /^Player options/.test(label(x))); if (own) { tapNode(own); await sleep(1500); }   // (a step further in since 4n6)
  let e = null; for (let i = 0; i < 8 && !e; i++) { u = await read(); e = u.find((x) => /^Equali[sz]er/.test(label(x))); if (!e) { drag(540, 1900, 540, 900); await sleep(1100); } }
  if (e) { tapNode(e); await sleep(1500); u = await read(); } const pre = u.find((x) => /^(Rock|Bass boost|Bass|Pop|Warm|Vocal)$/i.test(label(x))); check('the EQ is set', !!pre, words(u)); if (pre) { tapNode(pre); await sleep(1000); }
  for (let i = 0; i < 3 && !(await read()).some((x) => FOOT.Lyrics.test(label(x)) && x.cy > 1500); i++) { key('KEYCODE_BACK'); await sleep(1000); } }
await round('no lyrics, EQ on');
done();
