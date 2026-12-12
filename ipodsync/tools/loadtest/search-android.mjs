// Search on the phone for a song the library lacks (owner, 6 Nov: "only download when I click Download"; "it should filter out the 30 versions like Spotify"):
// the catalogue's versions of one song are one row ("+N versions"), a tap opens the song's page (title, artist, Download, Other versions) and nothing is
// fetched until Download. The catalogue is Deezer's public search, so the emulator needs the internet; the library is the mock's.
//   run-android.ps1 -Apk <apk> -Driver search-android.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireMock } from './require-mock.mjs';
import { requireEmulator, sh, sleep, setAdb, has, find, label, tapNode, tapAt, typeText, key, waitUi, dump, shot } from './adbui.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const PORT = Number(arg('port', 8297)) + 1;
setAdb(arg('adb', ''));
const PKG = 'app.flacie', MOCK = `http://127.0.0.1:${PORT}`, PHONE_BASE = `http://10.0.2.2:${PORT}`;
const kids = []; const stopAll = () => { for (const k of kids) { try { k.kill('SIGKILL'); } catch { } } };
process.on('exit', stopAll);
const log = (...a) => console.error('[search]', ...a);
const checks = [];
const check = (name, pass, detail = '') => { checks.push({ name, pass: !!pass, detail: String(detail) }); log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`); };
async function waitOk(url, tries = 150) { for (let i = 0; i < tries; i++) { try { if ((await fetch(url)).ok) return true; } catch { } await sleep(400); } return false; }

async function main() {
  kids.push(spawn('node', [path.join(here, 'mock.mjs'), '--port', String(PORT), '--host', '0.0.0.0', '--items', '30'], { stdio: 'ignore', windowsHide: true }));
  if (!await waitOk(`${MOCK}/System/Info/Public`)) throw new Error('mock did not start');
  await requireMock(MOCK);

  requireEmulator(); sh(`am force-stop ${PKG}`); sh(`pm clear ${PKG}`);
  sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`, { quiet: true });
  sh(`am start -n ${PKG}/com.ipodemu.ui.MainActivity`, { quiet: true });
  // wait until the button is laid out (has a size), not just named: the first dump can name it before it is drawn
  let ui = await waitUi((n) => !!find(n, 'Sign in with Jellyfin'), 120000, 2000);
  if (!ui) throw new Error('the Sign in with Jellyfin button never showed');
  tapNode(find(ui, 'Sign in with Jellyfin'));
  // the Back that puts the keyboard away sometimes lands before the keyboard is up and leaves the form: then the form is opened again
  for (let tries = 0; tries < 3; tries++) {
    ui = await waitUi((n) => has(n, 'Sign in with Quick Connect'), 30000, 1000);
    const field = ui?.find((n) => /EditText/.test(n.cls));
    tapAt(field.cx, field.cy); await sleep(1200); typeText(PHONE_BASE); await sleep(900); key('KEYCODE_BACK'); await sleep(1200);
    ui = await waitUi((n) => has(n, 'Sign in with Quick Connect') || has(n, 'Sign in with Jellyfin'), 20000, 1000);
    // a slow emulator can drop letters of the address: only go on with the whole address in the box, else clear it and type it again
    if (has(ui, 'Sign in with Quick Connect') && ui.some((n) => /EditText/.test(n.cls) && label(n).includes(PHONE_BASE.replace('http://', '')))) break;
    if (has(ui, 'Sign in with Quick Connect')) { const f2 = ui.find((n) => /EditText/.test(n.cls)); tapAt(f2.cx, f2.cy); await sleep(600); key('KEYCODE_MOVE_END'); for (let k = 0; k < 40; k++) key('KEYCODE_DEL'); key('KEYCODE_BACK'); await sleep(800); continue; }
    tapNode(find(ui, 'Sign in with Jellyfin'));
  }
  tapNode(find(ui, 'Sign in with Quick Connect'));
  await waitUi((n) => !has(n, 'Sign in with Quick Connect') && !has(n, 'Jellyfin server') && !has(n, 'Signing in'), 60000, 1500);
  await sleep(10000);
  const got = dump() ?? []; if (has(got, 'Got it')) tapNode(find(got, 'Got it'));

  const nav = find(dump() ?? [], 'Search', { minY: 2000 }); if (nav) tapNode(nav); await sleep(1500);
  const sb = await waitUi((n) => n.some((x) => /^Songs, albums/.test(label(x)) || /EditText/.test(x.cls)), 10000, 800);
  const box = (sb ?? []).find((x) => /^Songs, albums/.test(label(x))) ?? (sb ?? []).find((x) => /EditText/.test(x.cls) && x.cy < 800);
  if (box) tapAt(box.cx, box.cy); await sleep(800);
  typeText('you got the love florence'); await sleep(800); key('KEYCODE_BACK');   // the keyboard down (adb's Enter is not the keyboard's Search key)
  // typing shows quick suggestions first, with "All results for …" under them (9 Dec): the full results, where versions are grouped, are behind that line
  const sugg = await waitUi((n) => n.some((x) => /^All results for/.test(label(x)) || /version/.test(label(x))), 20000, 1000);
  const all = (sugg ?? []).find((x) => /^All results for/.test(label(x)));
  if (all) { tapNode(all); await sleep(1500); }
  const res = await waitUi((n) => n.some((x) => /version/.test(label(x))), 30000, 1500);
  shot(path.join(here, 'search-shot-results.png'));
  const grouped = (res ?? []).filter((x) => /\+\d+ versions?/.test(label(x)));
  // (since 11 Dec 22:10 Florence's own song can be the Top result card, its versions in the section under it)
  const fresh = dump() ?? [];
  const topCard = fresh.find((x) => /^Top result: you('ve)? got the love/i.test(label(x)));
  // owner, 11 Dec ~23:10: one recording is one row, different versions are rows of their own: no "+N versions" fold any more
  check('no "+N versions" fold (one row a recording, versions as their own rows)', grouped.length === 0, grouped.map(label).slice(0, 3).join(' | '));
  const titles = (res ?? []).map(label).filter((l) => /^you('ve)? got the love$/i.test(l));
  // (one row each in the library, the catalogue's grouped row and On SoundCloud's own upload, since 10 Dec one list, each song once)
  check('the same song is not listed again and again', titles.length <= 4, `${titles.length} rows titled You Got the Love`);

  // a tap on the row (its title, not its Download button) opens the song's page
  // a song row's title (not the search box, which holds the same words, nor an album card)
  // (since 10 Dec one list: the catalog's songs carry on the library's with no heading; theirs are the rows with a Download button)
  // a song row has its Download button on the same line (the catalog's album cards sit in the same section now, above the rows)
  // (its button says Play since 10 Dec; Download on older builds; an album card's round play button has its own label)
  const onRow = (x) => (res ?? []).some((d) => /^(Download|Play)$/.test(label(d)) && d !== x && Math.abs(d.cy - x.cy) < 70);
  const titled = (x) => /^you('ve)? got the love\b/i.test(label(x)) && !/EditText/.test(x.cls) && x.cy > 300 && onRow(x);
  // Florence's own row (the one with versions) first: the catalog's order of covers changes from day to day
  const withVersions = (x) => (res ?? []).some((d) => /florence.*\+\d+ versions?/i.test(label(d)) && Math.abs(d.cy - x.cy) < 70);
  const row = (res ?? []).find((x) => titled(x) && withVersions(x)) ?? (res ?? []).find(titled) ?? (res ?? []).find((x) => grouped.includes(x));
  // on the visible start of the title: a long title scrolls sideways (no "…", owner's rule), so its box runs past the screen and its middle
  // can land on the row's options button
  const topPlay = (dump() ?? []).find((x) => /^Play you('ve)? got the love/i.test(label(x)));
  if (topPlay) tapNode(topPlay); else if (row) tapAt(Math.max(row.x1, 0) + 40, row.cy);
  console.log('[search] tapped', topPlay ? label(topPlay) : row ? `${label(row)} at ${Math.max(row.x1, 0) + 40},${row.cy}` : 'nothing');
  await sleep(1500); console.log('[search] 1.5 s after the tap:', (dump() ?? []).map(label).filter(Boolean).slice(0, 30).join(' | '));
  // owner, 10 Dec: every result plays on a tap (streamed at once, saved as it plays); there is no song page in between and no Download button
  // (the test server has no download services: there the tap says so instead of playing; either way it acted on the tap)
  // (the phone's own download's sign since 10 Dec night is a small ring where Play was, named "Starting <title>")
  const page = await waitUi((n) => n.some((x) => /^Pause/i.test(label(x)) || /Downloads aren't set up|Downloads need FLACie Web|Getting|^Starting /i.test(label(x))), 20000, 500);
  shot(path.join(here, 'search-shot-page.png'));
  check('a tap plays the song at once', !!page, (page ?? []).map(label).filter(Boolean).slice(0, 10).join(' | '));
  check('no Download button on the results', !(page ?? []).some((x) => label(x) === 'Download'));

  // an album the library lacks: a tap opens its page (its songs, Download album), it does not start downloading
  // back to the results: since 10 Dec the tap played in place (no song page to leave), so Back would go Home; the Search tab keeps the search
  { const n = dump(); const tab = n && n.find((x) => /^search$/i.test(label(x)) && x.cy > 1900); if (tab) tapNode(tab); else key('KEYCODE_BACK'); await sleep(1500); }
  const res2 = await waitUi((n) => n.some((x) => /, (Album|EP|Single) by /.test(label(x))), 15000, 1000);   // the catalog's album cards (under Albums)
  const card = (res2 ?? []).find((x) => /, (Album|EP|Single) by /.test(label(x)) && !/In your library/.test(label(x)));
  if (card) tapAt(card.x1 + 60, card.y1 + 60);
  const albumPage = await waitUi((n) => n.some((x) => /^Play (album|ep|single)$/i.test(label(x))), 15000, 1000);
  shot(path.join(here, 'search-shot-album.png'));
  check('a tap on an album card opens its page with Play', !!albumPage, card ? label(card) : 'no album card');
  check('the album page lists its songs', !!albumPage && (has(albumPage, 'Songs') || has(albumPage, 'Loading the songs')));
  check('opening the album downloaded nothing', !!albumPage && !albumPage.some((x) => /Requested|Getting|Downloading/i.test(label(x))));

  const failed = checks.filter((c) => !c.pass).length;
  console.log(`search: ${checks.length - failed} passed, ${failed} failed`);
  fs.writeFileSync(path.join(here, 'result-search.json'), JSON.stringify(checks, null, 2));
  // where the search's time went (catalogue answer, each cover's wait / network / decode): the app logs it under FLACieSearch
  try { fs.writeFileSync(path.join(here, 'search-timings.txt'), sh('logcat -d -s FLACieSearch', { quiet: true })); } catch { }
  stopAll(); process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); try { shot(path.join(here, 'search-shot-failed.png')); } catch { } stopAll(); process.exit(1); });
