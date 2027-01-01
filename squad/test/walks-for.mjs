// Which phone walks a change needs (4k4, 24 Dec). phone-auto.yml asks it at every push of phone code, nightly-walks.yml every night.
//   node squad/test/walks-for.mjs <since> [until]     what the change between two commits would start, and why
//   node squad/test/walks-for.mjs --all               every walk that can judge by itself, as the night runs them
//   node squad/test/walks-for.mjs --push              in the workflow: the answer goes to $GITHUB_OUTPUT
// A changed walk runs itself; a phone file goes by the first row of SCREENS that knows it; one nobody listed gets the smoke walk, never nothing.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onlyVersion } from '../../ipodsync/tools/loadtest/smoke-groups.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), DIR = 'ipodsync/tools/loadtest', FLOW = 'phone-auto.yml';
/** GitHub's emulators at once, so the most walks a change starts. What was red goes again whole, however many, and a change still gets this many of its own beside it. */
export const MOST = 6, OWN = 3;
export const WALK = /^[a-z0-9-]+-android\.mjs( [A-Za-z0-9 ,._=-]*)?$/;

/** [files, the walks that look at them]: the closest walk first. The first row that knows a file is the one that counts, so the narrow rows stand above the wide ones. */
export const SCREENS = [
  // Home
  [/\/player\/HomeRadio\.kt$/, 'tuner home-short dial'],
  [/\/player\/(HomeTop\w*|SearchHello|Carousel|Infinity)\.kt$/, 'home-short dial look'],
  [/\/player\/HomeCover\.kt$/, 'home-cover home-short'],
  [/\/player\/HomeAll\w*\.kt$/, 'listen-again home-short'],
  [/\/player\/ForYou\w*\.kt$|\/(QuickPicks|Recommend|MadeLists)\.kt$/, 'pl dial home-short'],
  [/\/(HomeSnapshot|ListeningWeek|FirstSongs)\.kt$/, 'first-songs home-short'],
  [/\/(ListenQueue|HistorySync|PlayCounts|PlaysReporter)\.kt$/, 'listen-again'],
  [/\/library\/(DayMixes|ForYouMixes|GenreFamily)\.kt$|\/player\/ShelfUi\.kt$/, 'mixes pl dial home-short'],
  [/\/library\/(Autoplay\w*|SongVersions|Track)\.kt$/, 'one-song smoke'],
  [/\/library\/(Cover\w*|ArtCache|NasCover|WebCovers|RemoteArtFiles)\.kt$/, 'home-cover list-scroll look'],
  [/\/(Ahead|UiState)\.kt$|\/library\/(AheadQueue|WarmPlan|TapWarm|FirstFrameGate)\.kt$|baseline-prof\.txt$/, 'cold-start starts restart'],
  [/\/library\/(Favou?rite\w*|RatingStore|UserData)\.kt$/, 'page:liked-page smoke'],
  // the player, its bar and what lies over it
  [/\/player\/SimpleNp\.kt$/, 'simple np-cards'],
  [/\/player\/(ColourSignal|LivingSleeve|SleeveModel|SharedCover|NowPlaying\w*)\.kt$/, 'now-playing np-cards np-edges wide-tabs motion'],
  [/\/player\/(MiniDock|HoldBar|MotionPicks|Lively\w*|AliveMotion)\.kt$/, 'chip-rest dock lively'],
  [/\/player\/(SheetPull|Motion|MotionSpec|Gestures)\.kt$/, 'motion moves night'],
  [/\/player\/(SongMenuGroups|SongVersion|MakeVersionUi|RemixUi)\.kt$/, 'page:song-menu untested'],
  [/\/player\/(UpNextDrawer|QueueSave)\.kt$|\/playback\/Queue\w*\.kt$|\/UpNextMerge\.kt$/, 'smoke wide-tabs'],
  [/\/player\/(VizCover|JellyfinMark)\.kt$/, 'np-cards np-small viz now-playing'],
  [/\/player\/(VizMore|VizCover|WaveAnalyzer|FlacWave|LevelBar|Dust)\.kt$/, 'viz lyrics-look'],
  [/\/player\/InfoPanel\.kt$/, 'viz lyrics-look info-copy'],
  [/\/(LyricFill|Lyrics|LyricsTiming)\.kt$/, 'lyrics-timing lyrics-look np-cards np-edges'],
  [/\/player\/Seek\w*\.kt$|\/player\/ScrubModel\.kt$|\/playback\/DeferredSeek\.kt$/, 'lyrics-timing smoke'],
  // lists and pages
  [/\/player\/(FullPageUi|PlaylistLookUi|PlaylistRecsUi|LibraryCovers)\.kt$/, 'page:liked-page pl page:long-play'],
  [/\/library\/Playlist\w*\.kt$/, 'playlists pl share'],
  [/\/library\/ListSteps\.kt$/, 'show-more list-scroll fit'],
  [/\/player\/(ScrollAhead|RowRoom)\.kt$/, 'list-scroll fit'],
  [/\/player\/Explore\w*\.kt$|\/library\/(Search\w*|WebCatalog|MixedResults)\.kt$/, 'search link-search untested show-more'],
  [/\/(LinkImport\w*|ImportUi|TasteImportWords|LinkAnswers|SongLinks)\.kt$/, 'link-search pages'],
  [/\/library\/(DownloadTags|SongTags|AudioFacts|TrackTitles|LibraryFixes)\.kt$|\/library\/tags\//, 'info-copy smoke'],
  // the DJ, radio, other people, other devices
  [/\/player\/DjHelperUi\.kt$|\/playback\/DjAsk\w*\.kt$|\/library\/DjPlaylistEdits\.kt$/, 'dj-hold np-small dj-helper dial'],
  [/\/(player|playback)\/(Dj\w*|MicTurn|MicTiming|VoicePlay|PopLook)\.kt$/, 'dj dj-helper dj-hold'],
  [/\/(StationsUi|Stations|StationPlayer)\.kt$/, 'stations invites'],
  [/\/(RadioUi|RadioTuner|RadioUpNext|DabDial|LiveRadioUi|LiveRadio|LiveAudio|LiveReconnect|LiveCushion|AdBreak|RadioSong|RadioCache)\.kt$/, 'radio radio-places radio-drops sweep-radio'],
  [/\/(TogetherUi|JamUi|Jam)\.kt$/, 'jam-line sweep-jam'],
  [/\/(InviteUi|InviteLine|Invites|InvitePace)\.kt$/, 'invites sweep-jam'],
  [/\/library\/(ShareLinks|ListsLate)\.kt$|\/player\/SharedPageUi\.kt$/, 'share'],
  [/\/(DevicesUi|RemoteUi|WhereReporter|WhereYouWere)\.kt$/, 'devices phone-bits'],
  [/\/(Recognise\w*|TapToEar|HeardMatch)\.kt$/, 'recognise'],
  // settings, looks, signing in, the car
  [/\/player\/CarMode\.kt$|\/autosim\//, 'car'],
  [/\/player\/(HeadphoneTestUi|AudioChecks|EqUi)\.kt$|\/playback\/(Tone\w*|SharedEq|DjEq)\.kt$/, 'audio-test retro'],
  [/\/(ThemeColour|CoverBand|ContrastClamp)\.kt$/, 'theme-colour one-colour now-playing'],
  [/\/(Offline\w*|Download\w*|SmartDownload|OnPhone|DownloadsView)\.kt$|\/library\/offline\//, 'offline pages'],
  [/\/(SignalUi|Signal|WeakSignal|NextBuffer|StreamQuality|LosslessSwap|WebRetry|SyncRetry)\.kt$/, 'weak offline'],
  [/\/player\/(LoginUi|JellyfinMark|JellyfinSetup|IpodPicker)\.kt$|\/library\/Jellyfin(Auth|Discovery)\.kt$/, 'signin-steps first-tap first-songs'],
  [/\/library\/(AccountSync|JellyfinGate|JellyfinNet)\.kt$/, 'signin-away signin-steps smoke'],
  [/\/(AccountUi|AccountCatcher|PermissionUi|PermissionPlan)\.kt$/, 'night phone-bits'],
  [/\/player\/SettingsUi\.kt$/, 'offline night a11y'],
  [/\/playback\/(CarActions|CarRadio|PlaybackService)\.kt$/, 'radio-places car'],   // the buttons on the notification
  [/\/playback\/(Car\w*|Browse\w*|AppBrowseSource)\.kt$|\/src\/androidTest\//, 'car playlists'],
  [/\/(theme|input|nav)\/|\/ui\/(RetroActivity|IpodView|Feedback)\.kt$|\/IpodEngine\.kt$/, 'retro'],
  [/\/ui\/CrashActivity\.kt$/, 'pages'],
  [/\/player\/(NoCut|CappedWidth|PhoneFit|RowLabel|KitTokens|DeviceFrame)\.kt$/, 'nocut fit'],
  // used by every page: the smoke walk, and the ones that look at many pages
  [/\/player\/(PlayerUi|Modern|Kit\w*|Style|AppRoot|Widgets)\.kt$/, 'smoke sweep a11y eyes'],
  [/\/(App|Boot)\.kt$|\/ui\/MainActivity\.kt$|AndroidManifest\.xml$|proguard/, 'smoke starts'],
  [/\/playback\/TapClock\.kt$/, 'tap-steps'],   // where the time from a tap to the sound goes, on every kind of line (4q1)
  [/\/playback\//, 'smoke weak'],
  [/\/library\/(Kept\w*|Jellyfin\w*|Sync\w*|Library\w*|Scanner)\.kt$/, 'smoke first-songs'],
];
/** What no walk can say anything about: the unit tests run at the same push (web-smoke.yml), and words about the app. */
export const NOTHING = [/^android\/app\/src\/test\//, /^android\/app\/src\/main\/fonts-licence\//, /^android\/tools\//, /\.md$/];

/** A walk that is run in parts, or needs a word more to start. A push takes the first part, the night all of them. */
export const PARTS = {
  'show-more-android.mjs': ['--sizes phone,tablet', '--sizes smallest,smallest-big-text'],   // (all four ran past the half hour)
  'np-cards-android.mjs': ['--sizes phone,smallest,smallest-big-text', '--sizes tablet,tablet-lying'],   // (five sizes come close to the half hour a walk has)
  'lyrics-timing-android.mjs': ['--part usual', '--part hard', '--part sizes'],
  'retro-android.mjs': ['--only words', '--only app,hands', '--only fits,looks'],   // (27 Dec: all in one, the emulator stopped answering towards the end; the same parts alone pass)
  'link-search-android.mjs': ['--part results', '--part hard'],   // (26 Dec: stopped at the half hour with a third to go)
  'page-android.mjs': ['--page song-menu', '--page liked-page', '--page library-page', '--page long-play'],
  'theme-colour-android.mjs': ['--part usual', '--part sizes', '--part online'],   // (--part speed is read beside a release, by a person)
  'radio-drops-android.mjs': ['--part drops', '--part hour'],   // (every trouble alone; an hour of radio in ten minutes, 4u2)
  'phone-bits-android.mjs': ['--parts profile,search,device,cover', '--parts bar,barhard', '--parts pull'],   // (all in one took over 45 minutes)
};
/** Not run by themselves, and why. A new walk is not here, so it runs every night from its first day. */
export const NOT_ALONE = {
  'signin-android.mjs': 'only the sign-in other walks use',
  'phone-page-android.mjs': 'takes a picture, checks nothing',
  'phone-pages-android.mjs': 'takes pictures, checks nothing',
  'compare-android.mjs': 'numbers beside an old release, for a person; over half an hour',
  'motion-frames-android.mjs': 'numbers beside the last release, for a person',
  'memory-where-android.mjs': 'shows where the memory is, for a person',
  'np-cpu-android.mjs': 'numbers beside a release it has to be told, for a person',
  'presses-android.mjs': 'beside the last release, in the round before the next one (look.yml): three emulators for over half an hour',
  'scroll-android.mjs': 'numbers for a person',
};

export const walksOnDisk = (at = root) => fs.readdirSync(path.join(at, DIR)).filter((f) => /^[a-z0-9-]+-android\.mjs$/.test(f)).sort();
const line = (name) => { const [w, page] = name.split(':'), f = `${w}-android.mjs`; return page ? `${f} --page ${page}` : PARTS[f] ? `${f} ${PARTS[f][0]}` : f; };
/** Every walk of the night. */
export const every = (disk = walksOnDisk()) => disk.filter((w) => !NOT_ALONE[w]).flatMap((w) => PARTS[w]?.map((p) => `${w} ${p}`) ?? [w]);
/** The walks for one changed file: null = nobody listed it, [] = no walk can say anything about it. */
export function walksOf(file) {
  if (NOTHING.some((r) => r.test(file))) return [];
  const row = file.startsWith('android/') ? SCREENS.find(([r]) => r.test('/' + file)) : null; return row ? row[1].split(' ').map(line) : null;
}

/**
 * Changed files -> { run, later, unknown }. First the walks that changed themselves, then those that were red before, then each file's closest walk
 * (the one most files ask for first), then each file's second, and so on. What does not fit is named for the night.
 */
export function walksFor(files, { disk = walksOnDisk(), red = [], most = MOST } = {}) {
  const on = (w) => WALK.test(w) && disk.includes(w.split(' ')[0]) && !NOT_ALONE[w.split(' ')[0]], order = [], unknown = [], rows = [];
  const add = (w) => { if (on(w) && !order.includes(w)) order.push(w); };
  for (const f of files) {
    const own = f.startsWith(DIR + '/') ? path.posix.basename(f) : null;
    if (own) { if (/-android\.mjs$/.test(own)) add(line(own.replace(/-android\.mjs$/, ''))); else if (/^(adbui|signin-ui|mock|require-mock)\.mjs$/.test(own)) rows.push([line('smoke')]); continue; }
    if (!f.startsWith('android/')) continue;
    const w = walksOf(f)?.filter(on); if (w === undefined || (!w.length && walksOf(f).length)) { unknown.push(f); rows.push([line('smoke')]); } else if (w.length) rows.push(w);
  }
  const own = order.length; for (const w of red) add(w); const again = order.length - own;   // (all of them: a green run without one would take it off the Hub's list unrepaired)
  for (let i = 0; rows.some((r) => i < r.length); i++) {
    const asked = new Map(); for (const r of rows) if (r[i]) asked.set(r[i], (asked.get(r[i]) ?? 0) + 1);
    for (const [w] of [...asked].sort((a, b) => b[1] - a[1])) add(w);
  }
  const n = Math.max(most, again + OWN); return { run: order.slice(0, n), later: order.slice(n), unknown };
}

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const is = (...a) => { try { git(...a); return true; } catch { return false; } };
export function changed(since, until = 'HEAD') {
  const build = 'android/app/build.gradle.kts', l = git('diff', '--name-only', since, until, '--', 'android', DIR).split('\n').filter(Boolean);
  return l.filter((f) => f !== build || !onlyVersion(git('diff', '-U0', since, until, '--', build)));   // (every beta has a new version number)
}

/**
 * Since when this push has to look: the last run of this workflow that got as far as walking. Of the pushes that come while one walks only the newest
 * stays, so what the others had to look at would otherwise be looked at by nobody before the night. Its red walks go again too: a green run without them would take
 * the red one off the Hub's list although nothing was repaired. runs: newest first; jobs(id) -> [{name, conclusion}].
 */
export async function lastWalked(runs, jobs, reachable) {
  let asked = 0;
  for (const r of runs) {
    if (!['success', 'failure'].includes(r.conclusion) || !reachable(r.head_sha)) continue;
    if (r.conclusion === 'success') return { since: r.head_sha, red: [] };
    if (asked++ > 3) return null;
    const w = (await jobs(r.id)).map((j) => ({ walk: j.name.replace(/^.* \/ /, ''), how: j.conclusion })).filter((j) => WALK.test(j.walk) && ['success', 'failure'].includes(j.how));
    if (w.length) return { since: r.head_sha, red: w.filter((j) => j.how === 'failure').map((j) => j.walk) };   // (without one the build itself had failed)
  }
  return null;
}

async function push() {
  const { GITHUB_REPOSITORY: repo, GITHUB_REF_NAME: branch, GITHUB_TOKEN: token, GITHUB_OUTPUT: out, BEFORE: before = '' } = process.env;
  const api = async (p) => { const r = await fetch(`https://api.github.com/repos/${repo}/actions/${p}`, { headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${token}`, 'user-agent': 'walks-for' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`GitHub says ${r.status}`); return r.json(); };
  let last = null;
  try { last = await lastWalked((await api(`workflows/${FLOW}/runs?branch=${encodeURIComponent(branch)}&status=completed&per_page=50`)).workflow_runs, async (id) => (await api(`runs/${id}/jobs?per_page=50`)).jobs, (s) => /^[0-9a-f]{40}$/.test(s) && is('merge-base', '--is-ancestor', s, 'HEAD')); }
  catch (e) { console.log(`the runs before could not be read (${e.message}): only this push is looked at`); }
  const since = last?.since ?? (/^[0-9a-f]{40}$/.test(before) && is('cat-file', '-e', `${before}^{commit}`) ? before : 'HEAD~1'), r = walksFor(changed(since), { red: last?.red });
  fs.appendFileSync(out, `walks=${JSON.stringify(r.run)}\n`);
  const say = (t, m) => console.log(`::notice title=${t}::${m.replace(/%/g, '%25').replace(/[\r\n]+/g, ' ').slice(0, 900)}`);
  say('walks', `since ${since.slice(0, 9)}: ${r.run.join(', ') || 'none, no screen changed'}`);
  if (r.later.length) say('left for the night', r.later.join(', ')); if (r.unknown.length) say('no row in walks-for.mjs, so the smoke walk', r.unknown.join(', '));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [a, b] = process.argv.slice(2);
  if (a === '--push') await push();
  else if (a === '--all') console.log(JSON.stringify(every()));
  else if (a && !a.startsWith('-')) { const f = changed(a, b), r = walksFor(f); console.log(`${f.length} files\nrun:   ${r.run.join(', ') || 'none'}\nnight: ${r.later.join(', ') || '-'}\nunknown: ${r.unknown.join(', ') || '-'}`); }
  else { console.log('node squad/test/walks-for.mjs <since> [until] | --all | --push'); process.exit(2); }
}
