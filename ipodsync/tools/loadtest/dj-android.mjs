// The DJ on the phone, end to end on the emulator (owner, 6 Nov: "…"): a mock Jellyfin whose
// shared profile names a local FLACie Web, that FLACie Web with the DJ on (its voice a stand-in for Kokoro answering with a real clip), the APK signed in
// with Quick Connect, a song played, and the songs after it heard through. Prints the phone's DJ log (/api/diag) and the server's DJ lines.
// Started by run-android.ps1 -Driver dj-android.mjs (boots the emulator, installs the APK; its own mock takes --port, so this one uses the next port); standalone:
//   node dj-android.mjs --port 8297 [--voice-ms 8500: a slow voice] [--device-voice: the phone reads the lines itself]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { startVoice } from './dj-voice-standin.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, mediaSession, shot, openSongs, openSignIn } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1, WEB = Number(arg('web', 5391 + Number(process.env.FLACIE_PORT_SHIFT || 0))), VOICE = Number(arg('voice', 8093 + Number(process.env.FLACIE_PORT_SHIFT || 0)));
// how long the voice takes to make a clip: Kokoro on the owner's server takes 1.5-4.5 s (owner, 7 Nov: lines were dropped while it worked)
const VOICE_MS = Number(arg('voice-ms', 4500));
// "Device voice": every line is read by the phone's own engine, asleep until the first line of the session needs it
const DEVICE_VOICE = process.argv.includes('--device-voice');
setAdb(arg('adb', ''));
const PKG = 'app.flacie';
const MOCK = `http://127.0.0.1:${PORT}`, WEBURL = `http://127.0.0.1:${WEB}`;
const TOKEN = { 'X-Emby-Token': 'mock-token', 'X-Jellyfin-Server': `http://10.0.2.2:${PORT}`, 'content-type': 'application/json' };
const kids = [];
const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[dj]', ...a);

async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  // 1. the mock Jellyfin: 30 songs of 45 s, its shared profile naming the local FLACie Web
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30', '--wavsec', '45'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);
  const profile = { services: { flacieweb: { url: `http://10.0.2.2:${WEB}` } } };
  await fetch(`${MOCK}/DisplayPreferences/ipodplayer?userId=x&client=ipodplayer`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Emby-Token': 'mock-token' }, body: JSON.stringify({ CustomPrefs: { 'ipodplayer.profile': JSON.stringify(profile) }, Client: 'ipodplayer' }) });

  // 2. Kokoro's stand-in, in a thread of its own: every line is the same real clip, made as slowly as the real one
  const voice = await startVoice({ port: VOICE, ms: VOICE_MS, clip: path.join(here, 'dj-voice-sample.mp3') });
  // how long this walk's own thread stands still at a time (adb is waited for with execFileSync): what a voice answering from here was late by
  let still = 0, beat = Date.now(); setInterval(() => { still = Math.max(still, Date.now() - beat - 100); beat = Date.now(); }, 100).unref();

  // 3. FLACie Web with the DJ: Kokoro's voice (no Cloudflare), its own data folder
  const data = path.join(here, `.data-dj${Number(process.env.FLACIE_PORT_SHIFT) ? '-' + process.env.FLACIE_PORT_SHIFT : ''}`); fs.rmSync(data, { recursive: true, force: true }); fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'dj.json'), JSON.stringify({ Voice: 'kokoro:am_liam', AiLines: false, CapPercent: 50, Version: 2 }));
  const web = spawn('dotnet', ['FLACie.Server.dll'], { cwd: path.join(here, '.pub-dj'), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env,
    ASPNETCORE_URLS: `http://0.0.0.0:${WEB}`, FLACIE_JELLYFIN_URL: MOCK, FLACIE_JELLYFIN_INTERNAL_URL: MOCK, FLACIE_DATA: data, FLACIE_WEB_PLAYLISTS: 'off',
    FLACIE_DOWNLOADS: 'off', FLACIE_KOKORO_URL: `http://127.0.0.1:${VOICE}`, Logging__LogLevel__Default: 'Information', 'Logging__LogLevel__Microsoft.AspNetCore.Hosting.Diagnostics': 'Information' } });
  kids.push(web);
  const webLog = []; web.stdout.on('data', (d) => webLog.push(String(d))); web.stderr.on('data', (d) => webLog.push(String(d)));
  if (!await waitOk(`${WEBURL}/healthz`)) { log(webLog.join('').slice(-3000)); throw new Error('FLACie Web did not start'); }
  // the DJ on for the phone, at every song
  for (let i = 0; i < 30; i++) {
    const r = await fetch(`${WEBURL}/api/dj/settings`, { method: 'POST', headers: TOKEN, body: JSON.stringify({ enabled: true, phone: true, auto: true, chatty: 'every', captions: true, firstSong: true, talkAfterSkips: true, deviceVoice: DEVICE_VOICE }) });
    if (r.ok) { log('DJ settings:', (await r.text()).slice(0, 300)); break; }
    await sleep(1000);
  }

  // 4. the phone: signed in with Quick Connect (the profile brings FLACie Web), a song played
  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh('logcat -c', { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  let ui = await waitUi((n) => has(n, 'Sign in with Jellyfin'), 120000, 2000);
  ui = await openSignIn(ui);
  // the field may hold a suggested address: cleared first, and typed again until it reads right (as v1-shots.mjs does)
  const addr = `http://10.0.2.2:${PORT}`;
  // up to three goes: once the box was still empty after four (26 Dec; the keyboard moves the page, and the box was tapped where it had stood), and every check after it was red
  for (let go = 0; go < 3 && !(go && !has(dump() ?? [], 'Sign in with Quick Connect')); go++) {
  for (let i = 0; i < 4; i++) {
    const field = (dump() || []).find((n) => /EditText/.test(n.cls)); if (!field) { await sleep(1000); continue; }
    tapAt(field.cx, field.cy); await sleep(600); key('KEYCODE_MOVE_END'); key('--longpress KEYCODE_DEL'); await sleep(300);
    for (let k = 0; k < 3; k++) key('KEYCODE_DEL ' + 'KEYCODE_DEL '.repeat(12));
    typeText(addr); await sleep(1000);
    if ((dump() || []).some((n) => /EditText/.test(n.cls) && n.text === addr)) break;
  }
  key('KEYCODE_BACK'); await sleep(800);
  ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 20000, 1000);
  tapNode(find(ui, 'Sign in with Quick Connect'));
  await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  }
  if (has(dump() ?? [], 'Sign in with Quick Connect')) { log('FAIL the phone signs in (nothing after it could be checked)'); stopAll(); process.exit(1); }
  const step = (n) => { try { shot(path.join(here, `dj-shot-${n}.png`)); } catch { } log('screen', n + ':', (dump() ?? []).map(label).filter(Boolean).slice(0, 25).join(' | ')); };
  step('signed-in');
  await sleep(15000);   // the library, the account sync (FLACie Web's address) and the DJ settings
  // what the phone wrote back to the shared profile: its services show whether it took FLACie Web's address
  try { const back = JSON.parse((await (await fetch(`${MOCK}/DisplayPreferences/ipodplayer`, { headers: { 'X-Emby-Token': 'mock-token' } })).json()).CustomPrefs?.['ipodplayer.profile'] ?? '{}'); log('profile after sign-in: updated', back.updated ?? '(never pushed)', 'services', JSON.stringify(back.services ?? {}).slice(0, 300)); } catch (e) { log('profile unreadable:', e.message); }
  // play the first song in Search's song list
  // the songs list is Library > Songs, wherever its row stands now; tried again while a screen read comes back empty (Home's moving hero)
  let row = null;
  for (let k = 0; k < 8 && !row; k++) {
    const ui2 = dump(); const nav = ui2 && ui2.find((x) => label(x).toLowerCase() === 'library' && x.cy >= 1900);
    if (nav) { tapNode(nav); await sleep(2000); }
    await openSongs(); await sleep(1500);
    row = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 700 && n.cy < 2000)[0];
    if (!row) await sleep(1500);
  }
  step('songs');
  if (row) tapAt(500, row.cy);
  for (let i = 0; i < 40; i++) { if (mediaSession().state === 3) break; await sleep(500); }
  log('playing:', mediaSession().description);
  await sleep(200); still = 0;
  step('playing');
  await sleep(200); log(`the walk's own thread stood still for ${still} ms while the first line's voice was made`);
  // the first song's line (asked when it started, its clip made slowly), then Next part-way through the second song: a line asked after a skip
  await sleep(60000);
  // twice: the second lands on a song nobody asked about yet, so its line is asked for after the skip (the first's was asked ahead)
  log('Next pressed twice'); sh('input keyevent KEYCODE_MEDIA_NEXT', { quiet: true }); await sleep(1500); sh('input keyevent KEYCODE_MEDIA_NEXT', { quiet: true });
  // two more songs heard through (45 s each), so the DJ asks about the next and says it
  await sleep(100000);
  // a picture of Now Playing with the DJ on, for a person to look at: its row of seven controls (owner, 7 Nov: DJ on the left, the mic on the right)
  // (the mini player's title, just above the tab bar)
  const mini = (dump() ?? []).filter((n) => /^Song \d+$/.test(label(n)) && n.cy > 1900 && n.cy < 2200).pop();
  let sheetCheck = null;
  if (mini) {
    tapNode(mini); await sleep(2500); step('now-playing');
    // the DJ button's own sheet (owner, 2 Dec: it opened as a sliver, its title row alone): it opens at half height, its volume rows in sight
    const djBtn = (dump() ?? []).find((n) => /^DJ (on|off) for this queue$/.test(label(n)));
    if (djBtn) {
      tapNode(djBtn); await sleep(1800); step('dj-sheet');
      // it opens tall (its first setting, the DJ switch, in the upper part of the screen); the panel has grown since 2 Dec ("What's this song?", how
      // often, its voice), so the volume rows are a short scroll down (9 Dec)
      // (a reading of the screen comes back empty now and then: read again until the sheet is on it, 26 Dec)
      const look = async (re) => { let l = []; for (let i = 0; i < 6; i++) { l = dump() ?? []; if (l.some((n) => re.test(label(n)))) break; await sleep(700); } return l; };
      const open = await look(/for what's playing now$/), ys = [];
      const first = open.find((n) => /^On for what's playing now|^Off for what's playing now|^DJ$/.test(label(n)) && n.cy > 600);
      let rows = open.filter((n) => /^DJ volume/.test(label(n)));
      for (let i = 0; i < 4 && !(rows[0]?.cy < 2250); i++)   // (a swipe ends a little higher or lower each time: 2273 passed, 2307 failed, 26 Dec)
        { sh('input swipe 540 2100 540 1300 400', { quiet: true }); await sleep(900); const l = await look(/^DJ volume|^Music under the DJ|^Classic radio$/); rows = l.filter((n) => /^DJ volume/.test(label(n))); ys.push(rows[0]?.cy ?? `none of ${l.length}`); }
      sheetCheck = [`the DJ sheet opens tall and its volume row is there (top setting y ${first ? first.cy : 'not found'}, volume ${rows.length ? 'y ' + rows[0].cy : 'not found'}, after each swipe ${ys.join(' ')})`,
        !!first && first.cy < 1600 && rows.length > 0 && rows[0].cy < 2300, ''];
      sh('input keyevent KEYCODE_BACK', { quiet: true }); await sleep(800);
    } else sheetCheck = ['the DJ sheet opens with its volume row in sight', false, 'no DJ button on Now Playing'];
    sh('input keyevent KEYCODE_BACK', { quiet: true });
  }

  // 4b. spoken requests ("Hey Google, play ... on FLACie", the same path as the car's voice search) with the server up, down, and no signal at all
  // (owner, 25 Nov: "…", "…"). The answer must come at once or within the
  // phone's 6 s deadline, from the phone itself when FLACie Web can't be reached.
  const voiceChecks = [];
  const ask = (q) => { sh('logcat -c', { quiet: true }); sh(`am start -a android.media.action.MEDIA_PLAY_FROM_SEARCH --es query "${q}" -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true }); return Date.now(); };
  const heardLine = () => String(sh('logcat -d -s FLACieDiag', { quiet: true }) ?? '').split('\n').find((l) => /heard: /.test(l) && / -> /.test(l));
  async function waitHeard(ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const l = heardLine(); if (l) return { line: l.trim(), ms: Date.now() - t0 }; await sleep(300); } return { line: null, ms }; }
  async function waitPlaying(title, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if ((mediaSession().description ?? '').startsWith(title + ',')) return Date.now() - t0; await sleep(500); } return -1; }
  {
    ask('Song 7');
    const a = await waitHeard(15000); const p = await waitPlaying('Song 7', 8000);
    log('voice, server up:', a.line, `answer ${a.ms} ms, playing ${p} ms`);
    voiceChecks.push(['a spoken request with the server up is answered within the deadline', a.line && a.ms <= 8000, a.line]);
    // free speech (4q8): a slip put right in the same breath, then two things at once; judged by what the phone did
    { ask('play Song 3, no wait, make it Song 9');
      const f = await waitHeard(15000), pf = await waitPlaying('Song 9', 10000);
      voiceChecks.push(['4q8: a request put right in the same breath plays the song meant', pf >= 0, `${f.line ?? 'no answer'} | ${mediaSession().description}`]); step('voice-put-right');
      ask('play Song 11 next and pause it');
      const g = await waitHeard(15000); let st = null; for (let i = 0; i < 16 && (st = mediaSession().state) !== 2; i++) await sleep(500);
      voiceChecks.push(['4q8: two things in one sentence: the music is paused', st === 2, `${g.line ?? 'no answer'} | state ${st}`]); step('voice-two-things');
      sh('input keyevent KEYCODE_MEDIA_PLAY', { quiet: true }); await sleep(1500); sh('input keyevent KEYCODE_MEDIA_NEXT', { quiet: true });
      voiceChecks.push(['...and the other song comes next', await waitPlaying('Song 11', 12000) >= 0, mediaSession().description]);
      // what the phone tells the DJ with each request: the queue (a song put there comes out again) and the open page ("this album" is the page's, not the playing song's)
      { const said = async (q) => { ask(q); const h = await waitHeard(15000); await sleep(1500); return (h.line ?? 'no answer').replace(/^.*heard: /, ''); }, now = () => mediaSession().description ?? '', albumOf = (d) => d.split(', ').pop();
        const a1 = await said('play Song 5 next'), a2 = await said('is Song 5 in the queue'), a3 = await said('take Song 5 out of the queue'); sh('input keyevent KEYCODE_MEDIA_NEXT', { quiet: true }); await sleep(3000); const after = now();
        voiceChecks.push(['4q8: it knows the queue: a song put next is known to be there, and comes out when asked', /Song 5/.test(a1) && /^"is Song 5/.test(a2) && /Song 5/.test(a2.split(' -> ')[1] ?? '') && !/isn.t|not |at the end/i.test(a2.split(' -> ')[1] ?? '') && !/^Song 5,/.test(after), `${a1} | ${a2} | ${a3} | after Next: ${after}`]);
        const from = albumOf(now()), b1 = await said('show me the album'); await sleep(1500); step('voice-album-page');
        let other = ''; for (const n of [21, 24, 27]) { await said(`play Song ${n}`); if (await waitPlaying(`Song ${n}`, 8000) >= 0 && albumOf(now()) !== from) { other = now(); break; } }
        const b2 = await said('play this album'); await sleep(2500); step('voice-this-album');
        voiceChecks.push(['4q8: it knows the open page: "this album" plays the album on the screen', !!other && albumOf(now()) === from, `page ${from} (${b1}) | then ${other || 'no song of another album'} | ${b2} | playing ${now()}`]); }
      // what was turned down stays down: no jazz asked for, then "something else" three times (the mock's jazz is every fifth song: 2, 7, 12...)
      { const heard = [], jazz = (d) => Number(/^Song (\d+),/.exec(d)?.[1]) % 5 === 2;
        for (const q of ['play anything but jazz', 'play something else', 'play something else', 'play something else']) { ask(q); const h = await waitHeard(15000); await sleep(2500); heard.push({ said: (h.line ?? 'no answer').replace(/^.*heard: /, ''), now: mediaSession().description ?? '' }); }
        voiceChecks.push(['4q8: what was turned down stays down: no jazz after "anything but jazz"', heard.every((x) => /^Song \d+,/.test(x.now) && !jazz(x.now)), heard.map((x) => `${x.said} => ${x.now.split(',')[0]}`).join(' | ')]); }
      // one short question, done on the answer, and taken back. Where it stands is read in both places the phone keeps a playlist: the account's profile and its copy
      // in Jellyfin. The phone sends them a moment after the change, one behind the other, so they are waited for (one look 2.5 s later came too early, 1 Jan)
      const at = async () => {
        const jf = await (await fetch(`${MOCK}/__playlists`)).json();
        const prefs = await (await fetch(`${MOCK}/DisplayPreferences/ipodplayer`, { headers: { 'X-Emby-Token': 'mock-token' } })).json(), prof = JSON.parse(prefs.CustomPrefs?.['ipodplayer.profile'] ?? '{}');
        const mine = (prof.playlists ?? []).find((l) => /^night bus$/i.test(l.n));
        return { jellyfin: jf.some((l) => /^night bus$/i.test(l.Name)), songs: jf.find((l) => /^night bus$/i.test(l.Name))?.Ids.length ?? 0, account: !!mine, id: mine?.id, deleted: prof.deleted ?? [] };
      };
      const until = async (ok, ms = 45000) => { const t0 = Date.now(), seen = []; let s; do { s = await at(); const w = `account ${s.account}, Jellyfin ${s.jellyfin}`; if (!seen.length || !seen[seen.length - 1].endsWith(w)) seen.push(`${Date.now() - t0} ms: ${w}`); if (ok(s)) return { ...s, ok: true, seen: seen.join('; ') }; await sleep(300); } while (Date.now() - t0 < ms); return { ...s, ok: false, seen: seen.join('; ') }; };
      const turn = async (q) => { ask(q); const h = await waitHeard(15000); return (h.line ?? 'no answer').replace(/^.*heard: /, ''); };
      const q1 = await turn('add this to a playlist'); await sleep(2500);
      const q2 = await turn('Night bus'), there = await until((s) => s.account && s.jellyfin && s.songs === 1); step('voice-asked-once');
      // (only a playlist that was seen there can be seen to go; the account has to name it as deleted, so a list that merely failed to arrive is no undo)
      const q3 = await turn('no undo that'), gone = await until((s) => !s.account && !s.jellyfin && !!there.id && s.deleted.includes(there.id)); step('voice-undone');
      log('voice, asks once:', q1, '|', q2, '| there:', there.seen, '| undo:', q3, '| after it:', gone.seen);
      voiceChecks.push(['4q8: it asks which playlist, once, and adds it on the answer', /Which playlist/i.test(q1) && /Added .* to Night bus/i.test(q2), `${q1} | ${q2}`]);
      voiceChecks.push(['4q8: the new playlist, with its song, is in the account and in Jellyfin', there.ok, `${there.seen}; songs ${there.songs}`]);
      voiceChecks.push(['4q8: and takes it back when asked', there.ok && gone.ok, `${q3} | before: ${there.seen} | after: ${gone.seen}`]); }   // (not by the logged line: the phone words an undo itself, after it)
    // 2b6 (owner, 17 Dec: "…"): asked from the phone, the server's DJ makes one of
    // our live stations and the phone plays it
    { sh('logcat -c', { quiet: true }); ask('create a live radio station with jazz songs');
      const c = await waitHeard(15000); await sleep(6000); const d = mediaSession().description ?? '';
      log('voice, make a station:', c.line, '| playing:', d); step('voice-make-station');
      voiceChecks.push(['2b6: asked from the phone, the DJ makes a live station and it plays', !!c.line && /station/i.test(c.line.split(' -> ')[1] ?? '') && !/can.t find|only \d+ song|needs at least/i.test(c.line), (c.line ?? 'no answer') + ' | ' + d]); }
    // FLACie Web gone (the phone still has a network): answered by the phone, and the song plays from Jellyfin
    web.kill('SIGKILL'); await sleep(1500);
    ask('Song 12');
    const b = await waitHeard(15000); const pb = await waitPlaying('Song 12', 10000);
    log('voice, server down:', b.line, `answer ${b.ms} ms, playing ${pb} ms`);
    step('voice-server-down');
    voiceChecks.push(['with FLACie Web down the phone answers itself within 8 s', b.line && /phone, (no_server|weak_signal)/.test(b.line) && b.ms <= 8000, b.line]);
    voiceChecks.push(['and the asked-for song plays', pb >= 0, mediaSession().description]);
    // no signal at all: answered at once, saying why (nothing is downloaded on this emulator, so it says the song isn't downloaded)
    sh('svc wifi disable', { quiet: true }); sh('svc data disable', { quiet: true }); await sleep(4000);
    ask('Song 15');
    const c = await waitHeard(10000);
    log('voice, no signal:', c.line, `answer ${c.ms} ms`);
    step('voice-no-signal');
    voiceChecks.push(['with no signal the phone answers at once and says why', c.line && /No signal/.test(c.line) && c.ms <= 3000, c.line]);
    sh('svc wifi enable', { quiet: true }); sh('svc data enable', { quiet: true });
  }

  // 5. what happened
  const diag = path.join(data, 'diag'); const files = fs.existsSync(diag) ? fs.readdirSync(diag) : [];
  log('phone log entries:'); for (const f of files) for (const l of fs.readFileSync(path.join(diag, f), 'utf8').trim().split('\n')) { try { const o = JSON.parse(l); console.log(`  ${o.Kind}: ${o.Text}`); } catch { } }
  log('voice clips made:', voice.said(), `the slowest in ${voice.slowestMs()} ms (asked for: ${VOICE_MS})`);
  const asked = webLog.join('').split('\n').filter((l) => /Request (starting|finished)/.test(l) && /\/api\//.test(l));
  log('phone requests to FLACie Web:', asked.length); console.log(asked.slice(-40).join('\n'));
  const lc = String(sh('logcat -d', { quiet: true }) ?? '');
  fs.writeFileSync(path.join(here, 'dj-logcat.txt'), lc);
  fs.writeFileSync(path.join(here, 'dj-weblog.txt'), webLog.join(''));
  log('logcat lines:', lc.split('\n').length, '(dj-logcat.txt)');
  voice.close(); stopAll();

  // 6. the checks: the DJ was heard over the first song and after the skip, and no line was thrown away while its clip was being made
  const lines = [];
  for (const f of files) for (const l of fs.readFileSync(path.join(diag, f), 'utf8').trim().split('\n')) { try { const o = JSON.parse(l); if (o.Kind === 'dj' || o.Kind === 'skip') lines.push(o.Text); } catch { } }
  const checks = [];
  const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass }); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
  // a line asked when its song started is heard before the next song starts
  const heardBeforeNext = (from) => { for (let i = from + 1; i < lines.length; i++) { if (/the DJ's voice is playing/.test(lines[i])) return true; if (/" started \(/.test(lines[i])) return false; } return false; };
  const first = lines.findIndex((t) => /" started \(new_queue\)/.test(t));
  check('the DJ is heard over the first song', first >= 0 && heardBeforeNext(first), first < 0 ? 'no first song' : lines[first]);
  const skipped = lines.map((t, i) => /" started \(skip\): no line ready/.test(t) ? i : -1).filter((i) => i >= 0);
  check('the DJ is heard after Next onto a song nobody asked about', skipped.length > 0 && heardBeforeNext(skipped[skipped.length - 1]), skipped.length ? lines[skipped[skipped.length - 1]] : 'no such skip');
  const dropped = lines.filter((t) => /line dropped/.test(t));
  check('no line is dropped while its voice is made', dropped.length === 0, dropped.join(' | '));
  for (const [name, pass, detail] of voiceChecks) check(name, pass, detail ?? '');
  if (sheetCheck) check(...sheetCheck);
  const failed = checks.filter((c) => !c.pass).length;
  console.log(`dj: ${checks.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); stopAll(); process.exit(1); });
