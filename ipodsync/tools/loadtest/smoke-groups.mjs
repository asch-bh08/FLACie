// Which parts of the phone smoke a beta needs, from the phone files changed since the last beta (owner, 20 Dec, 3g2: "…").
//   node smoke-groups.mjs [since-ref]      prints the --only value for smoke-android.mjs: "all", "core" or a list such as "upnext,storage"
// "core" (sign-in, library, play, cost, crashes) always runs. Playback, library, start-up, build and shared-look changes, a big change, or a
// file nobody listed here run all 29. The build file with only a new version number (every beta has one) counts as no change.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EVERYTHING = [/\/playback\//, /\/library\//, /\/App\.kt$/, /\/Prefs\.kt$/, /build\.gradle\.kts$/, /AndroidManifest\.xml$/, /proguard/i, /\/ui\/MainActivity\.kt$/];
const BY_GROUP = {
  // [files] -> the group that looks at them
  skips: [/Player(Controller|Snap)?\.kt$/, /Stream|Skip|Transport/],
  relaunch: [/Restore|Boot|HomeSnapshot|Widget|PlayerUi|MiniDock/],
  storage: [/Settings|Storage|ArtCache|Cache|Download|Offline/],
  upnext: [/NowPlaying|UpNext|Queue|Sheet|Seek|Ring|PlayerUi|LivingSleeve|Sleeve|FullPage|InfoPanel|Infinity|SongMenu/],
};
/** Pages of their own that no group walks: the core checks are enough. */
const ALONE = /\/player\/(Home(Top|All)[^/]*|ForYou\w*|Devices\w*|Jam\w*|Invite\w*|Recognise\w*|Headphone\w*|Import\w*|LinkImport\w*|Account\w*|Legal\w*|Radio\w*|LiveRadio\w*|Remix\w*|MakeVersion\w*|Explore\w*|Playlist\w*|\w+Setup|Permission\w*|Eq\w*|SleepTimer\w*|Dust|Carousel)\.kt$/;

export function groupsFor(files) {
  const app = files.filter((f) => f.startsWith('android/') && !/\/src\/(test|androidTest)\//.test(f) && !/\.md$/.test(f));
  if (app.length > 40 || app.some((f) => EVERYTHING.some((r) => r.test(f)))) return 'all';
  const groups = Object.keys(BY_GROUP).filter((g) => app.some((f) => BY_GROUP[g].some((r) => r.test(f))));
  if (app.some((f) => !ALONE.test(f) && !Object.values(BY_GROUP).flat().some((r) => r.test(f)))) return 'all';
  return groups.length ? groups.join(',') : 'core';
}

/** A diff (git diff -U0) that changes nothing but the version number. */
export const onlyVersion = (diff) => { const l = diff.split('\n').filter((x) => /^[+-](?![+-]{2} )/.test(x)); return l.length > 0 && l.every((x) => /^[+-]\s*version(Code|Name)\s*=/.test(x)); };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const since = process.argv[2] ?? execFileSync('git', ['tag', '--list', 'v1.0.0-b*', '--sort=-v:refname'], { encoding: 'utf8' }).split('\n')[0].trim();   // by number: the tags are no longer ancestors since the history was rewritten (22 Dec)
  if (!since) { console.log('all'); process.exit(0); }
  const files = execFileSync('git', ['diff', '--name-only', `${since}..HEAD`, '--', ':/android'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const build = 'android/app/build.gradle.kts', diff = files.includes(build) ? execFileSync('git', ['diff', '-U0', `${since}..HEAD`, '--', `:/${build}`], { encoding: 'utf8' }) : '';
  console.log(groupsFor(files.filter((f) => f !== build || !onlyVersion(diff))));
}
