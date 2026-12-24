// Which pages of the app changed lately, and by which asks: [{kind:'web'|'phone', page, at, ids}], newest first, for the Hub's Review (4h0).
// Read from git and the table fit.mjs uses. A file that belongs to every page (the shared look) names no page, so it is left out: nothing is guessed.
import { MAP } from '../../ipodsync/tools/fit/pages.mjs';
import { gitIn } from './lib.mjs';

/** log = `git log --format=@%at %s --name-only`. At most 5 changes a page. */
export function pagesFrom(log) {
  const out = [], n = new Map(); let at = 0, ids = [], had = new Set();
  for (const l of log.split('\n')) {
    const c = /^@(\d+) (.*)$/.exec(l); if (c) { at = Number(c[1]) * 1000; ids = [...new Set(c[2].match(/\b[0-9][a-z][0-9][a-z]?\b/g) ?? [])]; had = new Set(); continue; }
    const row = l && MAP.find(([re]) => re.test(l)); if (!row) continue;
    for (const [kind, pages] of [['web', row[1]], ['phone', row[2]]]) for (const page of Array.isArray(pages) ? pages : []) {
      const k = `${kind}|${page}`; if (had.has(k) || (n.get(k) ?? 0) >= 5) continue; had.add(k); n.set(k, (n.get(k) ?? 0) + 1); out.push({ kind, page, at, ids });
    }
  }
  return out;
}
export function readPages(repo) {
  const r = gitIn(repo)(['log', '--since=14.days', '--no-merges', '--format=@%at %s', '--name-only', '--', 'ipodsync/src', 'android/app/src/main'], { must: false });
  return r.ok ? pagesFrom(r.out) : [];
}
