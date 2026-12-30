// A new pick on an account's own branch goes to the shared branch by itself, so the Hub shows it at once and not only with the next release (30 Dec).
// Touches no checkout: it builds the commit from the branch's files and pushes it, never by force.   node squad/board/picks-up.mjs [--dry]
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { checkPick } from './pick.mjs';
const REPO = process.env.SQUAD_REPO || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), SHARED = 'origin/ui/living-sleeve', dry = process.argv.includes('--dry');
const tmp = path.join(os.tmpdir(), `picks-up-${process.pid}`), env = { ...process.env, GIT_INDEX_FILE: tmp, GIT_TERMINAL_PROMPT: '0' };
const git = (...a) => execFileSync('git', a, { cwd: REPO, env, encoding: 'utf8', timeout: 60000, maxBuffer: 64 << 20, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
const say = t => console.log(`${new Date().toISOString().slice(0, 16)} ${t}`);
export const dirsOf = p => [...new Set(p.options.map(o => o.mockup).filter(Boolean).map(m => path.posix.dirname(m)))].filter(d => /^docs\/mockups\/[\w-]+$/.test(d));
function round() {
  git('fetch', '-q', 'origin', '+refs/heads/squad/*:refs/remotes/origin/squad/*', '+refs/heads/ui/living-sleeve:refs/remotes/origin/ui/living-sleeve'); const add = new Map(), titles = [];
  const list = b => git('ls-tree', '--name-only', b, 'docs/picks/').split('\n').filter(f => f.endsWith('.json')), have = new Set(list(SHARED)), since = Date.now() / 1000 - 4 * 86400;   // older branches have nothing new
  for (const b of git('for-each-ref', '--format=%(committerdate:unix) %(refname:short)', 'refs/remotes/origin/squad/').split('\n').map(l => l.split(' ')).filter(([t]) => +t > since).map(([, b]) => b)) {
    for (const f of list(b).filter(f => !have.has(f))) {
      if (add.has(f) || git('log', '-1', '--format=%h', SHARED, '--', f)) continue;   // was on the shared branch before: taken away on purpose
      let p; try { p = checkPick(JSON.parse(git('show', `${b}:${f}`))); } catch (e) { say(`${f} on ${b} is not ready: ${String(e.message).split('\n')[0]}`); continue; }
      const files = git('ls-tree', '-r', b, '--', f, ...dirsOf(p)).split('\n').filter(Boolean).map(l => l.match(/^(\d+) blob (\w+)\t(.+)$/)).filter(Boolean);
      if (p.options.some(o => o.mockup && !files.some(x => x[3] === o.mockup))) { say(`${f} on ${b}: a mockup is missing`); continue; }
      for (const [, mode, sha, name] of files) add.set(name, `${mode},${sha},${name}`); titles.push(`${p.title}${p.item ? ` (${p.item})` : ''}`);
    }
  }
  if (!titles.length) return true; if (dry) { say(`would bring: ${titles.join('; ')}, ${add.size} files`); return true; }
  git('read-tree', SHARED); for (const x of add.values()) git('update-index', '--add', '--cacheinfo', x);
  const sha = git('commit-tree', git('write-tree'), '-p', SHARED, '-m', `Picks for the Hub: ${titles.join('; ')}`);
  try { git('push', '-q', 'origin', `${sha}:refs/heads/ui/living-sleeve`); say(`brought: ${titles.join('; ')}`); return true; } catch { return false; }   // someone pushed in between: once more
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) { try { if (!round() && !round() && !round()) say('could not push, next time'); } catch (e) { say(`failed: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; } finally { fs.rmSync(tmp, { force: true }); } }
