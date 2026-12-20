// Which parts of the phone smoke a beta needs, from the phone files changed since the last beta (owner, 20 Dec, 3g2: "…").
//   node smoke-groups.mjs [since-ref]      prints the --only value for smoke-android.mjs: "all", "core" or a list such as "upnext,storage"
// "core" (sign-in, library, play, cost, crashes) always runs. Playback, library, start-up and build changes, or a big change, run all 29.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EVERYTHING = [/\/playback\//, /\/library\//, /\/App\.kt$/, /\/Prefs\.kt$/, /build\.gradle\.kts$/, /AndroidManifest\.xml$/, /proguard/i, /\/ui\/MainActivity\.kt$/];
const BY_GROUP = {
  skips: [/Player(Controller|Snap)?\.kt$/, /Stream|Skip|Transport/],
  relaunch: [/Restore|Boot|HomeSnapshot|Widget/],
  storage: [/Settings|Storage|ArtCache|Cache/],
  upnext: [/NowPlaying|UpNext|Queue|Sheet|Seek|Ring/],
};

export function groupsFor(files) {
  const app = files.filter((f) => f.startsWith('android/') && !/\/src\/(test|androidTest)\//.test(f) && !/\.md$/.test(f));
  if (app.length > 40 || app.some((f) => EVERYTHING.some((r) => r.test(f)))) return 'all';
  const groups = Object.keys(BY_GROUP).filter((g) => app.some((f) => BY_GROUP[g].some((r) => r.test(f))));
  return groups.length ? groups.join(',') : 'core';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const since = process.argv[2] ?? execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v1.0.0-b149.*', 'HEAD'], { encoding: 'utf8' }).trim();
  const files = execFileSync('git', ['diff', '--name-only', `${since}..HEAD`, '--', 'android'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  console.log(groupsFor(files));
}
