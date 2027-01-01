// SessionStart: a new chat gets the part of docs/waves/TEAM.md that every account reads first and who has claimed what, from the newest shared branch (4z8).
// Under 40 lines. Done within 3 seconds, always exit 0; when git or the network fails it says so in one line.
// Says nothing in the squad's own unattended chats (SQUAD_ACCOUNT: the runner tells them) and outside this project.
// Off until settings.json names it. By hand: echo '{}' | node .claude/hooks/team-part.mjs
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { input, project } from './keep-said.mjs';

const BRANCH = 'ui/living-sleeve', FILE = 'docs/waves/TEAM.md', NOW = 'docs/waves/NOW.md', LIMIT = Number(process.env.TEAM_PART_MS) || 2500, LINES = 26, CLAIMS = 8, WIDE = 200;
const FAILED = `The team part of ${FILE} and the claims could not be read from the server (git or network): read them yourself before you start.\n`;
/** From "## Every account" up to "## The one place"; '' when the file has no such part. */
export function part(text) {
  const t = text.replaceAll('\r\n', '\n'), i = t.search(/^## Every account/m), j = t.search(/^## The one place/m);
  if (i < 0 || j < i) return '';
  const l = t.slice(i, j).trim().split('\n');
  return (l.length > LINES ? [...l.slice(0, LINES), `(more in ${FILE})`] : l).join('\n').slice(0, 8000);
}
/** The claim lines of NOW.md, and whether a release stands still. */
export function claims(text) {
  const l = text.split(/\r?\n/).filter((x) => !/^\s*#/.test(x) && (/^(FREEZE|OPEN)\b/.test(x) || x.includes('|'))).map((x) => [...x].slice(0, WIDE).join(''));
  return `Claimed now (${NOW}):\n${l.length ? l.slice(0, CLAIMS).join('\n') : 'nothing'}${l.length > CLAIMS ? `\n(and ${l.length - CLAIMS} more)` : ''}`;
}
let child;
const git = (dir, ...a) => new Promise((ok) => { child = execFile('git', ['-C', dir, ...a], { windowsHide: true, maxBuffer: 4e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } }, (e, out) => ok(e ? null : out)); });

const say = (t) => new Promise((ok) => process.stdout.write(t, ok));
async function main() {
  const dir = project((await input()).cwd); if (!dir) return;
  ours = true;
  // The server's own answer, not whether the fetch went well: with several accounts on one PC two fetches at once get in each other's way.
  const sha = /^[0-9a-f]{40,64}(?=\s)/.exec(await git(dir, 'ls-remote', 'origin', `refs/heads/${BRANCH}`) ?? '')?.[0]; if (!sha) return say(FAILED);
  let t = await git(dir, 'show', `${sha}:${FILE}`);
  if (t === null) { await git(dir, 'fetch', '-q', '--no-tags', 'origin', BRANCH); t = await git(dir, 'show', `${sha}:${FILE}`); }
  const p = part(t ?? '');
  if (!p) return say(FAILED);
  const now = await git(dir, 'show', `${sha}:${NOW}`);
  await say(`From ${FILE}, the newest one:\n\n${p}\n\n${now === null ? `Claims: no ${NOW} there.` : claims(now)}\n`);
}
let ours;
if (process.argv[1] === fileURLToPath(import.meta.url) && !process.env.SQUAD_ACCOUNT) {
  setTimeout(() => { child?.kill(); process.stdout.write(ours ? FAILED : '', () => process.exit(0)); }, LIMIT);   // (no git is left waiting behind)
  try { await main(); } catch { if (ours) await say(FAILED); }
  process.exit(0);
}
