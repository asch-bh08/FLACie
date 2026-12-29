// Which pages a change can affect: the one table fit.mjs --changed and affected-specs.mjs both read. Edit the table, not the code below it.
import { execSync } from 'node:child_process';

// The pages fit.mjs walks. route ':album' / ':playlist' = whichever one the test library lists first. np = Now Playing open (over Home), pane = its tab.
// noBar: a page with a player of its own and no player bar, so there is no bar to tuck away (24 Dec: the check waited for one there and called the page broken).
export const PAGES = [
  { id: 'home', route: '/' }, { id: 'search', route: '/search' }, { id: 'library', route: '/library' }, { id: 'songs', route: '/songs' },
  { id: 'albums', route: '/albums' }, { id: 'album', route: ':album' }, { id: 'artist', route: '/artist/Hires%20Lab' }, { id: 'playlists', route: '/playlists' },
  { id: 'playlist', route: ':playlist' }, { id: 'radio', route: '/radio' }, { id: 'settings', route: '/settings' }, { id: 'devices', route: '/devices' },
  { id: 'jam', route: '/jam' }, { id: 'account', route: '/account' },
  // the quieter pages (3g7, 22 Dec): walked at the usual sizes, left out of --every (the deploy's check stays as quick as it was) unless named
  ...[['headphones', '/headphones'], ['artists', '/artists'], ['genres', '/genres'], ['favorites', '/favorites'], ['recent', '/recent'], ['explore', '/explore'], ['charts', '/charts'],
    ['downloads', '/downloads'], ['import', '/import'], ['stations', '/stations'], ['dashboard', '/dashboard'], ['together', '/together'],
    // (24 Dec, 4g9: pages this check never opened)
    ['genre', '/genre/Electronic'], ['playlist-edit', ':playlist-edit'], ['retro', '/retro'], ['ipod', '/ipod'], ['car', '/car'], ['radio-station', '/radio/station/dance'],
    // (25 Dec, 4g9: See all on Home, a mix, the setup guide again)
    ['all-mixes', '/all/mixes'], ['all-artists', '/all/artists'], ['made', ':made'], ['setup', '/setup']].map(([id, route]) => ({ id, route, quiet: true, noBar: ['retro', 'ipod', 'car'].includes(id) })),
  { id: 'np', np: true }, { id: 'np-lyrics', np: true, pane: 'Lyrics' }, { id: 'np-info', np: true, pane: 'Info' }, { id: 'np-queue', np: true, pane: 'Up next' },
];
/** Pages of the website the walk leaves out, each with its reason. A new page has to be in PAGES or here (test/split.test.mjs). */
export const NOT_WALKED = {
  '/login': 'before signing in: 1z-signin-look.spec looks at it, 320 to 1440 wide', '/s/{Id}': 'a shared link, seen without an account: 1z-share.spec looks at it',
  '/imports/{JobId}/downloads': 'needs an import that is running', '/admin': 'the same page as /dashboard', '/error': 'one line of text', '/not-found': 'one line of text', '/signout': 'no page of its own',
};
const NP = ['np', 'np-lyrics', 'np-info', 'np-queue'];

// file (a regular expression on the path from the repo root, forward slashes) -> web pages, phone screens, words that find its Playwright specs
// (a spec is picked when its text has one of the words, or its file name has one of the web page names, as in 1z-home-three.spec.ts).
// The first row that matches wins, so the narrow rows come first. 'all' = every page (or every phone screen). A file no row matches counts as
// 'all' (the safe side).
export const MAP = [
  //  file                                                                  web pages                         phone screens            spec words
  // nothing on screen to look at
  [/^docs\/|\.md$|^ipodsync\/tests\/|^ipodsync\/tools\/|^android\/.*\/test\/|\.github\//i, [],              [],                     []],
  [/FLACie\.Core\/|FLACie\.Server\/(Services|Api)\//i,                     [],                                [],                     []],
  // Android: one screen each
  [/android\/.*HomeTopUi\.kt|android\/.*ForYouUi\.kt|android\/.*HomeSnapshot/i, [],                           ['home'],               []],
  [/android\/.*Search[^/]*\.kt/i,                                          [],                                ['search'],             []],
  [/android\/.*(Library|Playlist)[^/]*\.kt/i,                              [],                                ['library'],            []],
  [/android\/.*SettingsUi\.kt/i,                                           [],                                ['settings'],           []],
  [/android\/.*DevicesUi\.kt|android\/.*JamUi\.kt/i,                       [],                                ['devices'],            []],
  [/android\/.*(NowPlayingUi|PlayerUi|FullPageUi)\.kt/i,                   [],                                ['np'],                 []],
  [/android\/.*\.kt$/i,                                                    [],                                'all',                  []],
  [/Pages\/Home\.razor|\/home[^/]*\.css$|HomeData|HomeSpeed/i,              ['home'],                          [],                     ['home-tri', 'htri-', 'odial', 'Quick picks']],
  [/Pages\/Search\.razor|design-i-search\.css|SearchBox/i,                 ['search'],                        [],                     ["'/search", 'sr-section', 'SearchBox']],
  [/Pages\/LibraryHome\.razor|design-i-library\.css/i,                     ['library'],                       [],                     ["'/library'", 'lib-tile']],
  [/Pages\/Songs\.razor/i,                                                 ['songs'],                         [],                     ["'/songs'"]],
  [/Pages\/Albums?\.razor|design-i-detail\.css/i,                          ['albums', 'album'],               [],                     ["'/albums'", '/album/', 'detail-head']],
  [/Pages\/Artists?\.razor/i,                                              ['artist'],                        [],                     ['/artist/']],
  [/Pages\/Playlists?\.razor|PlaylistEdit|design-i-playlists\.css/i,       ['playlists', 'playlist'],         [],                     ["'/playlists'", '/playlist/', 'pl-grid']],
  [/page-c\.css|PageButtons|PageCBar/i,                                     ['album', 'artist', 'playlist', 'favorites', 'recent'], [],  ['page-buttons', 'pl-hero', 'detail-head']],
  [/Pages\/Headphones\.razor|audio-test\.css|headphones\.js/i,              ['headphones'],                    [],                     ["'/headphones'"]],
  [/Pages\/Radio|Stations|radio\.css|LiveStation/i,                        ['radio'],                         [],                     ["'/radio", 'radio-sec', 'st-row']],
  [/Pages\/Settings\.razor|settings\.css/i,                                ['settings'],                      [],                     ["'/settings"]],
  [/Pages\/Devices\.razor|devices\.css/i,                                  ['devices'],                       [],                     ["'/devices'", 'dv-']],
  [/Pages\/JamPage\.razor|Together|Jam/i,                                  ['jam'],                           [],                     ["'/jam'", 'jam-', "'/together'"]],
  [/Pages\/Account\.razor/i,                                               ['account'],                       [],                     ["'/account'"]],
  [/NowPlaying\.razor|living-sleeve\.css|Lyrics|design-j-music\.css/i,     NP,                                [],                     ['.ls', 'living-sleeve', 'bar-song']],
  // the bar and the chip are on every page
  [/PlayerBar\.razor|TopBar\.razor|mini-player\.css|design-i-bar\.css|orbit\.css|motion\.js/i, 'all',        [],                     ['.player', 'top-chip', 'bar-tuck-key']],
  // shared looks and the layout: everything
  [/app\.css|kit\.css|design-[a-z]+\.css|MainLayout|tokens|flacie\.js|Shared\//i, 'all',                      [],                     ['*']],
];

/** The pages and phone screens a list of changed files touches: { web: ids | 'all', phone: ids | 'all', words: [...], files: [...] }. */
export function pagesForFiles(files) {
  const web = new Set(), phone = new Set(), words = new Set();
  let webAll = false, phoneAll = false;
  for (const f of files) {
    const p = f.replace(/\\/g, '/');
    const row = MAP.find(([re]) => re.test(p));
    if (!row) { webAll = true; words.add('*'); continue; }
    const [, w, ph, ws] = row;
    if (w === 'all') webAll = true; else w.forEach((x) => web.add(x));
    if (ph === 'all') phoneAll = true; else ph.forEach((x) => phone.add(x));
    ws.forEach((x) => words.add(x));
  }
  return { web: webAll ? 'all' : [...web], phone: phoneAll ? 'all' : [...phone], words: [...words] };
}

/** Files changed since <ref> (default: where this branch left origin/ui/living-sleeve), plus uncommitted and new files of the app (pictures and test leftovers lying about made every update check every page: 28 Dec). */
export function changedFiles(repo, ref) {
  const git = (c) => { try { return execSync('git ' + c, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const base = ref || git('merge-base HEAD origin/ui/living-sleeve') || 'HEAD';
  const list = [git(`diff --name-only ${base}`), git('ls-files --others --exclude-standard -- ipodsync/src android/app/src')].join('\n');
  return [...new Set(list.split(/\r?\n/).filter(Boolean))];
}
