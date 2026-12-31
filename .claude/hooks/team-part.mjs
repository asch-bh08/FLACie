// SessionStart: a new chat gets the part of docs/waves/TEAM.md that every account reads first, from the newest shared branch (4z8).
// Says nothing in the squad's own unattended chats (SQUAD_ACCOUNT: the runner tells them), outside this project, offline, or when anything is wrong. Done within 4 seconds, always exit 0.
// Off until settings.json names it. By hand: echo '{}' | node .claude/hooks/team-part.mjs
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { input, project } from './keep-said.mjs';

const BRANCH = 'ui/living-sleeve', FILE = 'docs/waves/TEAM.md', LIMIT = 4000, MOST = 8000;
/** From "## Every account" up to "## The one place"; '' when the file has no such part. */
export function part(text) {
  const t = text.replaceAll('\r\n', '\n'), i = t.search(/^## Every account/m), j = t.search(/^## The one place/m);
  return i < 0 || j < i ? '' : t.slice(i, j).trim().slice(0, MOST);
}
let child;
const git = (dir, ...a) => new Promise((ok) => { child = execFile('git', ['-C', dir, ...a], { windowsHide: true, maxBuffer: 4e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }, (e, out) => ok(e ? null : out)); });

async function main() {
  const dir = project((await input()).cwd); if (!dir) return;
  // The server's own answer, not whether the fetch went well: with several accounts on one PC two fetches at once get in each other's way.
  const sha = /^[0-9a-f]{40,64}(?=\s)/.exec(await git(dir, 'ls-remote', 'origin', `refs/heads/${BRANCH}`) ?? '')?.[0]; if (!sha) return;
  let t = await git(dir, 'show', `${sha}:${FILE}`);
  if (t === null) { await git(dir, 'fetch', '-q', '--no-tags', 'origin', BRANCH); t = await git(dir, 'show', `${sha}:${FILE}`); }
  const p = part(t ?? ''); if (p) await new Promise((ok) => process.stdout.write(`From ${FILE}, the newest one:\n\n${p}\n`, ok));
}
if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.SQUAD_ACCOUNT) {
  setTimeout(() => { child?.kill(); process.exit(0); }, LIMIT);   // (no git is left waiting behind)
  try { await main(); } catch { /* never in the way of a chat */ }
  process.exit(0);
}
