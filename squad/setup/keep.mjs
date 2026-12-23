// Keeps a PC's disk free by itself (22 Dec, 4b7): the runner starts it twice a day.   node squad/setup/keep.mjs [--dry] [--hand <folder>]
// It only ever removes what a build or a test makes again: named folders, ignored by git, holding no tracked file, in a working copy nobody has used for
// two days (half a day when under 10 GB is free); and releases older than the newest three that are on GitHub too.
// Working copies themselves, sources, private notes, keys, emulators, tools and other people's folders are never touched.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

const git = (cwd, ...a) => { try { return execFileSync('git', a, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
const names = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
export const freeGB = (d) => { const s = fs.statfsSync(d); return s.bavail * s.bsize / 1e9; };

/** The build and test folders a working copy may have. */
export function made(w) {
  const c = ['android/app/build', 'android/build'];
  for (const a of ['ipodsync/src', 'ipodsync/tests']) for (const p of names(path.join(w, a))) for (const b of ['bin', 'obj', 'TestResults']) c.push(`${a}/${p}/${b}`);
  for (const f of names(path.join(w, 'ipodsync/tests/web-smoke'))) if (/^(\.pub-|test-results)/.test(f)) c.push(`ipodsync/tests/web-smoke/${f}`);
  return c.filter((x) => { try { return fs.lstatSync(path.join(w, x)).isDirectory(); } catch { return false; } });
}
/** When somebody last used this working copy: its git index and HEAD, and the newest of its build folders. */
export function lastUsed(w, folders = []) {
  const dir = git(w, 'rev-parse', '--absolute-git-dir')?.trim(); if (!dir) return Date.now();   // can't be read: treated as in use
  let t = 0; for (const f of [path.join(dir, 'index'), path.join(dir, 'HEAD'), path.join(dir, 'logs', 'HEAD'), ...folders.map((x) => path.join(w, x))]) try { t = Math.max(t, fs.statSync(f).mtimeMs); } catch { }
  return t || Date.now();
}
/** What may go in one working copy: ignored by git and no tracked file inside. */
export function removable(w, now, days) {
  const f = made(w); if (!f.length || now - lastUsed(w, f) < days * 864e5) return [];
  return f.filter((x) => git(w, 'check-ignore', '-q', x) !== null && git(w, 'ls-files', '--', x) === '');
}
/** The release folders to remove: older than the newest [keep], and published. */
export function oldReleases(folders, published, keep = 3) {
  const n = (f) => Number(/^release-b149\.(\d+)$/.exec(f)?.[1] ?? NaN), all = folders.filter((f) => n(f)).sort((a, b) => n(b) - n(a));
  return all.slice(keep).filter((f) => published.includes(`v1.0.0-b149.${n(f)}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dry = process.argv.includes('--dry'), i = process.argv.indexOf('--hand'), hand = i > 0 ? process.argv[i + 1] : 'C:/FLACie-handoff';
  const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'), before = freeGB(repo), days = before < 10 ? 0.5 : 2; let count = 0;
  const drop = (d) => { count++; console.log(`${dry ? 'would remove' : 'removed'} ${d}`); if (!dry) try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 2 }); } catch (e) { console.log(`  in use, left: ${e.code}`); } };
  for (const w of (git(repo, 'worktree', 'list', '--porcelain') ?? '').split('\n').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9).trim())) if (fs.existsSync(w)) for (const x of removable(w, Date.now(), days)) drop(path.join(w, x));
  const old = names(hand).filter((f) => /^release-b149\.\d+$/.test(f));
  if (old.length > 3) { let tags = []; try { tags = execFileSync('gh', ['release', 'list', '-L', '200', '--json', 'tagName', '-q', '.[].tagName'], { cwd: repo, encoding: 'utf8', windowsHide: true }).split('\n').map((t) => t.trim()); } catch { } for (const f of oldReleases(old, tags)) drop(path.join(hand, f)); }
  console.log(`${count} folders, free ${before.toFixed(1)} -> ${freeGB(repo).toFixed(1)} GB`);
}
