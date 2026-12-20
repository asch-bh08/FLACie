// affected-specs.mjs: the Playwright spec files (ipodsync/tests/web-smoke) a change can break, so a ship runs those and not all of them.
//
//   node ipodsync/tools/fit/affected-specs.mjs [<git ref>] [--files a,b,c] [--why]
//   TESTS="$(node ipodsync/tools/fit/affected-specs.mjs)" bash C:/FLACie-handoff/ship-web.sh <label>
//
// The changed files (since <ref>, default the merge-base with origin/ui/living-sleeve, plus uncommitted ones; or --files) go through the table in
// pages.mjs. Each row gives words (routes and class names); a spec is picked when its text has one of them, or its file name has the page's name
// (1z-home-three.spec.ts for Home). A change to shared looks ('*') picks every spec. Prints the spec names on one line,
// space-separated, or nothing when no web page is touched. --why prints, per spec, the word that picked it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pagesForFiles, changedFiles } from './pages.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '..', '..', '..');
const dir = path.join(repo, 'ipodsync', 'tests', 'web-smoke');
const argv = process.argv.slice(2);
const fi = argv.indexOf('--files');
const files = fi >= 0 ? argv[fi + 1].split(',') : changedFiles(repo, argv.find((a) => !a.startsWith('--') && argv[argv.indexOf(a) - 1] !== '--files'));
const pick = pagesForFiles(files);
const specs = fs.readdirSync(dir).filter((f) => f.endsWith('.spec.ts')).sort();
let chosen;
if (pick.words.includes('*')) chosen = specs.map((s) => [s, '(shared look: every spec)']);
else {
  const words = pick.words;
  // the page names: a spec named for the page (1z-home-three.spec.ts); np's panes count as np
  const names = new Set((pick.web === 'all' ? [] : pick.web).map((x) => x.split('-')[0]));
  chosen = [];
  for (const s of specs) {
    const parts = s.replace(/\.spec\.ts$/, '').toLowerCase().split(/[-_.]/);
    const byName = parts.find((x) => names.has(x));
    if (byName) { chosen.push([s, 'its name: ' + byName]); continue; }
    const text = fs.readFileSync(path.join(dir, s), 'utf8');
    const w = words.find((x) => text.includes(x));
    if (w) chosen.push([s, w]);
  }
}
if (argv.includes('--why')) { console.log(`${files.length} files -> ${chosen.length} of ${specs.length} specs`); for (const [s, w] of chosen) console.log(`${s}  <- ${w}`); }
else console.log(chosen.map(([s]) => s).join(' '));
