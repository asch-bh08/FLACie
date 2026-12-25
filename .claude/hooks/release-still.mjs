// While a release is made nobody else lands app code on the shared branch (4k4, 25 Dec): such a push is turned down with what to do instead. Notes, tools and
// checklists go through, and so does what a red test of the release needs, said in the command itself: RELEASE_FIX=1 git push ...
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP = ['ipodsync', 'android'], SHARED = 'ui/living-sleeve';
/** What a command pushes to the shared branch: { from, dir }, or null. */
export function landing(command, cwd = process.cwd()) {
  let dir = cwd;
  for (const part of String(command).split(/&&|\|\||[;\n|]/)) {
    const cd = /^\s*cd\s+("[^"]+"|'[^']+'|\S+)\s*$/.exec(part); if (cd) { dir = path.resolve(dir, cd[1].replace(/^['"]|['"]$/g, '')); continue; }
    const p = /^\s*((?:\w+=\S*\s+)*)git\s+(?:-C\s+(\S+)\s+)?push\b(.*)$/.exec(part); if (!p) continue;
    const to = p[3].split(/\s+/).map((w) => w.replace(/^['"+]+|['"]+$/g, '')).find((w) => w.replace(/^.*:/, '').replace(/^refs\/heads\//, '') === SHARED);
    if (to) return { from: to.includes(':') ? to.split(':')[0] : SHARED, dir: p[2] ? path.resolve(dir, p[2]) : dir, fix: /\bRELEASE_FIX=[^0\s]/.test(p[1]) };
  }
  return null;
}
/** Why this push has to wait, or ''. by: who froze it; files: the app's files it would land. */
export const waits = (by, me, l, files) => (!l || !by || by === me || l.fix || !files.length ? '' : `The release stands still: ${by} froze the shared branch and this would land app code (${files.slice(0, 3).join(', ')}${files.length > 3 ? ` and ${files.length - 3} more` : ''}). Push it to your own branch, take the next item, and land after the OPEN line in docs/waves/NOW.md. Only what a red test of the release needs goes in: RELEASE_FIX=1 git push ...`);

if (process.argv[1] === fileURLToPath(import.meta.url) && process.env.SQUAD_ACCOUNT) {
  let s = ''; for await (const d of process.stdin) s += d;
  try {
    const { tool_input: t = {}, cwd } = JSON.parse(s), l = landing(t.command, cwd);
    if (l) {
      const git = (...a) => { const r = spawnSync('git', a, { cwd: l.dir, encoding: 'utf8', windowsHide: true, timeout: 12000 }); if (r.status !== 0) throw new Error(r.stderr); return r.stdout; };
      const { frozen, now } = await import('../../squad/board/claim.mjs'), by = frozen(now());
      if (by) {
        git('fetch', '-q', 'origin', SHARED); const files = git('diff', '--name-only', `FETCH_HEAD...${l.from}`, '--', ...APP).split('\n').filter(Boolean);
        if (/\bcommit\b/.test(t.command)) files.push(...git('diff', '--name-only', 'HEAD', '--', ...APP).split('\n').filter(Boolean));   // (committed by the same command)
        const why = waits(by, process.env.SQUAD_ACCOUNT.toLowerCase(), l, [...new Set(files)]); if (why) { console.error(why); process.exitCode = 2; }
      }
    }
  } catch { }   // (never in the way when it can't read the question)
}
