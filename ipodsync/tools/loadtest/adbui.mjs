// Small adb + uiautomator helper used by run-android.mjs (also a CLI for poking at the emulator by hand):
//   node adbui.mjs dump                 list what uiautomator sees (text / content-desc / bounds)
//   node adbui.mjs tap "Sign in"        tap the first node whose text or content-desc contains the string
//   node adbui.mjs shot out.png         screenshot
//   node adbui.mjs text "http://10.0.2.2:8296"
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ADB = process.env.ADB || path.join(process.env.ANDROID_HOME || path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'), 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
export const setAdb = (p) => { if (p) ADB = p; };

/** Which device adb would talk to (ANDROID_SERIAL, or the only one attached). Refuses unless it is an emulator (emulator-NNNN): these drivers wipe the app
 *  (pm clear / uninstall), which must never happen on the owner's phone. Called by every script that clears the app, and by adb() itself for those commands. */
let emuOk = false;
export function requireEmulator() {
  if (emuOk) return;
  let serial = '';
  try { serial = execFileSync(ADB, ['get-serialno'], { encoding: 'utf8', timeout: 20000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { }
  if (!/^emulator-\d+$/.test(serial)) {
    console.error(`REFUSING TO RUN: the adb target is "${serial || 'none / ambiguous'}", not an emulator (emulator-NNNN). This tool clears the app's data; never run it on a phone. ` +
      'Start the emulator and set ANDROID_SERIAL to it (emulator-5554 is the first).');
    process.exit(3);
  }
  emuOk = true;
}
const WIPES_APP = /\bpm\s+(clear|uninstall)\b|(^|\s)uninstall\b/;

export function adb(args, { buffer = false, timeout = 90000, quiet = false } = {}) {
  if (WIPES_APP.test(args.join(' '))) requireEmulator();
  try { return execFileSync(ADB, args, { encoding: buffer ? 'buffer' : 'utf8', maxBuffer: 256 * 1024 * 1024, timeout, stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'pipe'] }); }
  catch (e) { const out = e.stdout ? e.stdout.toString() : ''; if (quiet) return out; throw new Error(`adb ${args.join(' ')} failed: ${e.message}\n${out}`); }
}
// after a wipe Android still takes the app's old task away, and a start in that moment is killed with it ("remove task": a walk then looked at an empty screen
// for a minute, proven 30 Dec in first-tap): the wipe is over when the task is off the list, a moment later
const settled = (cmd) => /^pm clear \S+$/.test(cmd) ? `${cmd}; for i in 1 2 3 4 5 6 7 8 9 10; do dumpsys activity recents | grep -q "${cmd.slice(9)}/" || break; sleep 1; done; sleep 2` : cmd;
export const sh = (cmd, o) => { cmd = settled(cmd); if (/statusbar expand/.test(cmd)) shadeMeant = true; if (/statusbar collapse/.test(cmd)) shadeMeant = false; return adb(['shell', cmd], o); };

/** Android's own shade lies over the app: its switches are read, not the app's buttons. */
export const shadeOver = (nodes) => ['Internet', 'Bluetooth', 'Flashlight', 'Do Not Disturb'].filter((w) => nodes.some((n) => label(n).split(',')[0] === w)).length >= 3;
/** Pulled down by a finger that began too near the top edge: every step after it failed for that alone (4r1). A walk that opens the shade itself (statusbar expand) keeps it. */
let shadeMeant = false;
export let shadeCount = 0;

/** STOP_AT=<n>: a walk is over after its n-th FAIL, or at once when the app crashed. What follows a page that did not open says nothing new and waits a minute each (4r1). */
export function stopper(most, end) {
  let n = 0;
  return (line) => { if (!most) return; if (/^THE APP CRASHED/.test(line)) n = most; else if (/^(\[[\w-]+\] )?FAIL /.test(line)) n++; else return; if (n >= most) { const e = end; end = null; e?.(); } };
}
const most = Number(process.env.STOP_AT || 0);
if (most) {
  const was = console.log.bind(console), see = stopper(most, () => { was(`STOPPED after ${most} FAIL: the rest was not walked`); setTimeout(() => process.exit(1), 1500); });   // (the picture of the FAIL is still taken)
  console.log = (...a) => { was(...a); see(String(a[0] ?? '')); };
}

// (a space that never breaks is a space to who reads the screen: tests wait for the words, not for how a line may wrap)
const unesc = (s) => s.replace(/&#160;|\u00a0/g, ' ').replace(/&#10;/g, '\n').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export function parseDump(xml) {
  const nodes = [];
  for (const m of xml.matchAll(/<node\b([^>]*?)\/?>/g)) {
    const a = {};
    for (const x of m[1].matchAll(/([\w:-]+)="([^"]*)"/g)) a[x[1]] = unesc(x[2]);
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(a.bounds || '');
    if (!b) continue;
    const [x1, y1, x2, y2] = b.slice(1).map(Number);
    nodes.push({ text: a.text || '', desc: a['content-desc'] || '', cls: a.class || '', id: a['resource-id'] || '', clickable: a.clickable === 'true', scrollable: a.scrollable === 'true', selected: a.selected === 'true', checked: a.checked === 'true',
      x1, y1, x2, y2, cx: Math.round((x1 + x2) / 2), cy: Math.round((y1 + y2) / 2), w: x2 - x1, h: y2 - y1 });
  }
  return nodes;
}

/** uiautomator dump (null when it could not get an idle state, which happens while music plays or a spinner runs). */
export function dump() {
  for (let i = 0; i < 3; i++) {
    const r = adb(['shell', 'uiautomator dump /sdcard/ui.xml'], { quiet: true, timeout: 40000 });
    dumpSaid = /dumped to/i.test(r) ? '' : r.replace(/\s+/g, ' ').trim().slice(0, 120) || 'uiautomator said nothing in 40 s';
    // (the phone's own bars hung: then nothing can be read and their box lies over the app to the end, 18 reds in the radio walk of 31 Dec. Only an emulator has the su that starts them again)
    if (dumpSaid && /Not Responding: com\.android\.systemui/.test(adb(['shell', 'dumpsys window windows'], { quiet: true }))) { anrCount++; adb(['shell', 'su 0 killall com.android.systemui'], { quiet: true }); spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 8000)']); continue; }
    if (!dumpSaid) {
      const x = adb(['shell', 'cat /sdcard/ui.xml'], { quiet: true });
      if (x.startsWith('<?xml')) {
        const nodes = parseDump(x);
        // a slow software-rendered emulator sometimes shows "<app> isn't responding": press Wait, and look again
        const anr = nodes.find((n) => /isn't responding|isn.t responding/i.test(label(n)));
        if (anr) { const w = nodes.find((n) => n.text === 'Wait'); if (w) { tapAt(w.cx, w.cy); anrCount++; } continue; }
        if (!shadeMeant && shadeOver(nodes)) { shadeCount++; adb(['shell', 'cmd statusbar collapse'], { quiet: true }); spawnSync(process.execPath, ['-e', 'setTimeout(() => {}, 700)']); continue; }
        return nodes;
      }
    }
  }
  return null;
}
export let anrCount = 0;
/** Why the last [dump] gave nothing ('' when it did): a screen that keeps moving can't be read, which is not the same as a button that is not there. */
export let dumpSaid = '';
/** What is on the screen, for an error's own words. */
export const onScreen = () => { const u = dump(); return u ? `on screen: ${u.map(label).filter(Boolean).slice(0, 14).join(' | ') || 'nothing with a name'}` : `the screen could not be read: ${dumpSaid || 'no answer'}`; };
export const label = (n) => (n.text || n.desc || '');
export const has = (nodes, s) => !!nodes && nodes.some((n) => label(n).includes(s));
export function find(nodes, s, opts = {}) {
  if (!nodes) return null;
  const re = s instanceof RegExp ? s : null;
  const hit = nodes.filter((n) => (re ? re.test(label(n)) : label(n).includes(s)) && (!opts.minY || n.cy >= opts.minY) && n.w > 0 && n.h > 0);
  return hit[opts.last ? hit.length - 1 : 0] ?? null;
}
/** The Library's Songs, from the Library page: the button is below the first screen since 22 Dec (3r8). False when it isn't there. */
export async function openSongs() {
  let chip = find(dump(), /^Songs$/);
  // down, then back up to the top: a library still being read has no Songs yet, and it came in above once the page had been scrolled past it (25 Dec, cold start).
  // Songs stands at the very foot of the Library: six short swipes did not reach it on every phone
  for (let i = 0; i < 28 && !chip; i++) { if (i < 14) drag(500, 1600, 500, 800); else drag(500, 800, 500, 1600); await sleep(700); chip = find(dump(), /^Songs$/); }
  if (chip) { tapNode(chip); await sleep(2500); }
  return !!chip;
}
export const tapAt = (x, y) => sh(`input tap ${x} ${y}`);
/**
 * A finger over the screen that always moves on its way. `input swipe` waits for the app to take the finger down, and once that takes longer than the swipe it lifts it at the
 * other end without one move in between: the app sees a tap, which closed the open graph instead of turning to the next (GitHub's slow emulator, 23 Dec).
 */
export const drag = (x1, y1, x2, y2, steps = 6) => sh(`input motionevent DOWN ${Math.round(x1)} ${Math.round(y1)}; ` + Array.from({ length: steps }, (_, i) => `input motionevent MOVE ${Math.round(x1 + (x2 - x1) * (i + 1) / steps)} ${Math.round(y1 + (y2 - y1) * (i + 1) / steps)}; `).join('') + `input motionevent UP ${Math.round(x2)} ${Math.round(y2)}`);
export function tapNode(n) { tapAt(n.cx, n.cy); }
export function tapText(s, opts) { const n = find(dump(), s, opts); if (!n) return false; tapNode(n); return true; }
export function typeText(s) {
  sh(`input text '${s.replace(/ /g, '%s')}'`);
  // a slow emulator still types when the command is back, so an address is waited for (22 Dec); and it can lose the end for good ("http://10.0.2.2:",
  // 23 Dec, the viz and devices walks, then "Can't reach the server"): once the field stands still, what is missing is typed after it
  let was = null;
  // (any text of four letters up, 26 Dec: "contact daft punk" came in as "contact daft p", and "evening" as "evenin", so the tuner walk looked for a mix that was not there)
  const url = /^https?:/.test(s); if (url || s.length >= 4) for (let i = 0; i < (url ? 14 : 6); i++) {
    const rest = missing(s, (dump() ?? []).map((n) => n.text || label(n) || '')); if (rest === '' || (rest === null && !url && i > 1)) return;
    if (rest && rest === was) { sh(`input text '${rest}'`); was = null; } else was = rest;
    sh('sleep 0.4');
  }
}
/** What is still to be typed of [s]: '' when a field has all of it, null when no field holds a beginning of it (nothing to go on from). */
export function missing(s, fields) {
  if (fields.some((t) => t.includes(s))) return '';
  const part = fields.filter((t) => t.length >= 4 && s.startsWith(t)).sort((a, b) => b.length - a.length)[0]; return part ? s.slice(part.length) : null;
}
export const key = (k) => sh(`input keyevent ${k}`);
/** The keyboard put away, only when one stands there: Back with none shown leaves the page (the sign-in form, 30 Dec). Android's own word for it, mInputShown,
 * stays true with every keyboard switched off; what counts is a keyboard's window with something drawn in it. */
export async function keysAway(ms = 800) {
  if (/mInputShown=true/.test(sh('dumpsys input_method', { quiet: true })) && /mHasSurface=true/.test(sh('dumpsys window InputMethod', { quiet: true }))) key('KEYCODE_BACK');
  await sleep(ms);
}
export function shot(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try { fs.writeFileSync(file, adb(['exec-out', 'screencap', '-p'], { buffer: true, timeout: 30000 })); } catch (e) { /* screenshots are best effort */ }
  // on the host GPU screencap goes blank after a few minutes (a flat PNG, up to about 20 KB on a big screen: on 26 Dec black ones got past 12 KB); the emulator's own screenshot of its display still works
  try {
    if (!fs.existsSync(file) || fs.statSync(file).size < 24000) adb(['emu', 'screenrecord', 'screenshot', path.resolve(file)], { quiet: true, timeout: 30000 });
  } catch (e) { /* best effort */ }
}
/** Wait until fn(nodes) is truthy (polling uiautomator); returns the nodes or null on timeout. */
export async function waitUi(fn, timeoutMs = 60000, every = 1500) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) { const n = dump(); if (n && fn(n)) return n; await sleep(every); }
  return null;
}

/** Opens the sign-in form from the first page and answers the screen with its field on it. Pressed again as long as the field is not there: on a slow machine the first press
 *  landed while the page still moved, nothing opened, and the walk broke off at a field that was not there (the dock walk, 30 Dec). Null when it never opens. */
export async function openSignIn(ui) {
  for (let i = 0; i < 4; i++) {
    const b = find(ui, 'Sign in with Jellyfin'); if (b) tapNode(b);
    const open = await waitUi((n) => n.some((x) => /EditText/.test(x.cls)), 12000, 1000); if (open) return open;
    ui = dump();
  }
  return null;
}

// ---- playback state, from the media session (works while music plays: uiautomator does not) ----
/** What the player says, looked at about once a second by a program of its own while the walk does other things: a walk that reads the screen for seconds misses a name that stood
 *  there only shortly. [each] gets every reading and when it was so (this PC's clock, also when the walk only gets to it later); answers how to stop it. */
export function watchSession(each) {
  const ahead = Number(sh('date +%s%N').trim().slice(0, 13)) - Date.now();
  // (only the lines that are read: a pipe that fills up while the walk stands still would stop the watching)
  const p = spawn(ADB, ['shell', "while true; do dumpsys media_session | grep -E 'package=|PlaybackState|description=|queueTitle='; echo T=$(date +%s%N) ==END==; sleep 0.7; done"], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let buf = ''; p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('==END==')) >= 0; buf = buf.slice(i + 7)) { const one = buf.slice(0, i); each(readSession(one), Number((/T=(\d{13})/.exec(one) ?? [0, Date.now() + ahead])[1]) - ahead); } });
  return () => { try { p.kill('SIGKILL'); } catch { } };
}

export function mediaSession() { return readSession(sh('dumpsys media_session', { quiet: true, timeout: 30000 })); }
function readSession(t) {
  const pkg = /package=(?:app\.flacie|com\.ipodemu)[\s\S]{0,2500}/.exec(t)?.[0] ?? '';
  const st = /PlaybackState \{state=(?:\w+\()?(\d+)/.exec(pkg), md = /metadata:.*?description=([^\n]*)/.exec(pkg), q = /queueTitle=([^\n]*)/.exec(pkg);
  const pos = /position=(\d+)/.exec(pkg);
  return { found: !!pkg, state: st ? Number(st[1]) : null, description: md ? md[1].trim() : null, position: pos ? Number(pos[1]) : null, queueTitle: q ? q[1].trim() : null };
}

/** Why there is no song: what Android itself answered about its media sessions, and what stands on the screen, in one line (a run's pictures need a sign-in, a red line does not). */
export function noSong() {
  const t0 = Date.now(), t = sh('dumpsys media_session', { quiet: true, timeout: 30000 }) || '', ms = Date.now() - t0;
  const whose = [...new Set([...t.matchAll(/package=(\S+)/g)].map((m) => m[1]))], own = /package=(app\.flacie|com\.ipodemu)/.exec(t)?.[1];
  const app = ['app.flacie', 'com.ipodemu'].map((p) => sh(`pidof ${p}`, { quiet: true })?.trim()).filter(Boolean).join(' ');
  return `sessions: ${t.length} letters in ${ms} ms, of ${whose.join(', ') || 'nobody'}${own ? '' : `; ${t.trim().slice(0, 80).replace(/\s+/g, ' ')}`}; the app ${app ? 'runs' : 'does not run'}; ${onScreen()}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'dump') { const n = dump(); if (!n) console.log('(no dump)'); else for (const x of n) if (x.text || x.desc || x.clickable) console.log(`${x.clickable ? 'C' : ' '} [${x.x1},${x.y1}][${x.x2},${x.y2}] ${JSON.stringify(x.text)} ${x.desc ? 'desc=' + JSON.stringify(x.desc) : ''} ${x.cls.split('.').pop()}`); }
  else if (cmd === 'tap') console.log(tapText(rest.join(' ')) ? 'tapped' : 'not found');
  else if (cmd === 'shot') shot(rest[0] || 'shot.png');
  else if (cmd === 'text') typeText(rest.join(' '));
  else if (cmd === 'media') console.log(JSON.stringify(mediaSession()));
  else console.log('dump | tap <text> | shot <file> | text <str> | media');
}
/** A song stays silent: whose fault is it? Whether the walk's own server answers this machine, and the emulator (outside the app), how its network stands, how many connections it has in which state. */
export async function lineState(port) {
  const t0 = Date.now(), host = await fetch(`http://127.0.0.1:${port}/System/Ping`, { signal: AbortSignal.timeout(8000) }).then((r) => r.status, (e) => e.name), took = Date.now() - t0, q = { quiet: true, timeout: 30000 };
  const one = (c) => String(sh(c, q) || '').replace(/\s+/g, ' ').trim().slice(0, 260);
  return `the server answers this machine ${host} in ${took} ms; the emulator: ${one(`(echo "GET /System/Ping HTTP/1.0"; echo "Host: x"; echo) | nc -w 6 10.0.2.2 ${port} | head -1`) || 'no answer'}; ping ${one('ping -c 2 -W 2 10.0.2.2 | grep -E "transmitted"') || 'none'}; network ${one('dumpsys connectivity | grep -m1 -i "active default network"')}; connections by state ${one("cat /proc/net/tcp /proc/net/tcp6 | awk '{print $4}' | sort | uniq -c")}`;
}
