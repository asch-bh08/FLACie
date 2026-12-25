// While a release is made nobody else lands app code on the shared branch (4k4, 25 Dec): such a push is turned down with what to do instead. Notes, tools and
// checklists go through, and so does what a red test of the release needs, said in the command itself: RELEASE_FIX=1 git push ...
// It guards against landing by habit, not against a trick: a push whose text does not name the shared branch is not seen (settings.json).
// While frozen, what can't be judged beforehand (new commits made by the same command, a folder that isn't written out) has to be pushed by a command of its own.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = ['ipodsync', 'android'], SHARED = 'ui/living-sleeve';
const bare = (w) => w.replace(/^['"+({]+|['")};]+$/g, '');
/** What a command pushes to the shared branch: { from, dir (null: not to be read from the text), fix, makes: it makes commits first }, or null. */
export function landing(command, cwd = process.cwd()) {
  let dir = cwd, makes = false;
  const text = String(command).replace(/\\\r?\n/g, ' ').replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g, '\n')
    .replace(/(\s(?:-\w*m|--message)[ =]?\s*)("(?:\\.|[^"\\])*"|'[^']*')/g, '$1""');   // (a commit's message is not a command)
  for (const part of text.split(/&&|\|\||[;\n|]|\$\(/)) {
    const cd = /^[\s({]*cd\s+("[^"]+"|'[^']+'|\S+)\s*$/.exec(part); if (cd) { const d = bare(cd[1]); dir = /[$`*]/.test(d) ? null : dir && path.resolve(dir, d.replace(/^~(?=\/|$)/, process.env.HOME ?? '~')); continue; }
    const g = /\bgit((?:\s+(?:-[Cc]\s*(?:"[^"]*"|'[^']*'|\S+)|--?[\w-]+(?:=\S+)?))*)\s+([a-z-]+)\b(.*)$/.exec(part); if (!g) continue;
    if (/^(merge|cherry-pick|rebase|commit|checkout|switch|pull|reset|am|revert)$/.test(g[2])) { makes = true; continue; }
    if (g[2] !== 'push') continue;
    const to = g[3].split(/\s+/).map((w) => bare(w.replace(/\d?>.*$/, ''))).find((w) => w.replace(/^.*:/, '').replace(/^refs\/heads\//, '') === SHARED); if (!to) continue;
    const c = /\s-C\s*("[^"]*"|'[^']*'|\S+)/.exec(g[1]), at = c && bare(c[1]);
    return { from: to.includes(':') ? to.split(':')[0] : SHARED, dir: at ? (/[$`]/.test(at) || !dir ? null : path.resolve(dir, at)) : dir, fix: /\bRELEASE_FIX=[^0\s]/.test(part.slice(0, g.index)), makes };
  }
  return null;
}
/** Why this push has to wait, or ''. by: who froze it; files: the app's files it would land, null when that can't be known. */
export function waits(by, me, l, files) {
  if (!l || !by || by === me || l.fix) return '';
  const still = `The release stands still: ${by} froze the shared branch`, fix = 'Only what a red test of the release needs goes in: RELEASE_FIX=1 git push ...';
  if (l.makes || !files) return `${still}, and this command does not show what it would land. Push in a command of its own, with the folder written out (git -C /folder push origin HEAD:${SHARED}). ${fix}`;
  return !files.length ? '' : `${still} and this would land app code (${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}). Push it to your own branch, take the next item, and land after the OPEN line in docs/waves/NOW.md. ${fix}`;
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.env.SQUAD_ACCOUNT) {
  let s = ''; for await (const d of process.stdin) s += d;
  try {
    const { tool_input: t = {}, cwd } = JSON.parse(s), l = landing(t.command, cwd);
    if (l) {
      const { frozen, now } = await import('../../squad/board/claim.mjs'), by = frozen(now());   // (no answer about the freeze: not in the way)
      let files = null;
      if (by && l.dir && !l.makes) try {
        const git = (...a) => { const r = spawnSync('git', a, { cwd: l.dir, encoding: 'utf8', windowsHide: true, timeout: 12000 }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout; };
        git('fetch', '-q', 'origin', SHARED); files = git('diff', '--name-only', `FETCH_HEAD...${l.from}`, '--', ...APP).split('\n').filter(Boolean);
      } catch { }
      const why = waits(by, process.env.SQUAD_ACCOUNT.toLowerCase(), l, files); if (why) { console.error(why); process.exitCode = 2; }
    }
  } catch { }
}
