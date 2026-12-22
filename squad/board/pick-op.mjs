// Keeps the owner's answer to a pick, from the Hub. JSON on stdin: {op:"answer", id, choice, note}   (choice: an option's key, "none" or "mix")
// Written to docs/picks/<id>.answer.json (only this tool writes those), committed alone and pushed. Prints {ok, op, id, pushed} or {ok:false, error}. PUBLIC repo.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRANCH, REPO, Refused, clean, gitIn, sleep, stdin, withLock } from './lib.mjs';
import { PICK, checkPick } from './pick.mjs';

const git = gitIn(REPO), gitPath = (p) => path.resolve(REPO, git(['rev-parse', '--git-path', p]).out.trim());
const busy = () => ['rebase-merge', 'rebase-apply', 'MERGE_HEAD'].some((f) => fs.existsSync(gitPath(f)));
const SECRET = /PRIVATE KEY-----|sk-ant-[\w-]{10}|gh[pousr]_\w{20}|github_pat_\w{20}|tskey-[\w-]{10}|AKIA[0-9A-Z]{16}/;

export async function pickOp(o) {
  if (o?.op !== 'answer') throw new Refused('op must be answer');
  if (typeof o.id !== 'string' || !PICK.test(o.id)) throw new Refused('bad pick id');
  const note = typeof o.note === 'string' && o.note.trim() ? clean(o.note, 1000) : '';
  if (SECRET.test(note)) throw new Refused('that looks like a password or key: picks are public');
  return withLock(path.join(path.resolve(REPO, git(['rev-parse', '--git-common-dir']).out.trim()), 'squad-board.lock'), async () => {
    if (git(['branch', '--show-current']).out.trim() !== BRANCH || busy()) throw new Refused('the main checkout is busy, try again');
    const q = path.join(REPO, 'docs', 'picks', `${o.id}.json`), f = `docs/picks/${o.id}.answer.json`, file = path.join(REPO, f);
    if (!fs.existsSync(q)) throw new Refused('no such pick');
    if (fs.lstatSync(file, { throwIfNoEntry: false })?.isFile() === false) throw new Refused('not a plain file');
    const keys = checkPick(JSON.parse(fs.readFileSync(q, 'utf8'))).options.map((x) => x.key);
    if (![...keys, 'none', 'mix'].includes(o.choice)) throw new Refused('no such option');
    fs.writeFileSync(file, JSON.stringify({ choice: o.choice, note, at: new Date().toISOString() }, null, 1) + '\n');
    git(['add', '--', f]); git(['commit', '-qm', `Pick: ${o.id} = ${o.choice}`, '--', f]);
    for (let i = 0; i < 5; i++) {
      if (git(['push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`], { must: false }).ok) return { ok: true, op: 'answer', id: o.id, pushed: true };
      if (i) await sleep(300 + Math.random() * 1200);
      if (!git(['pull', '-q', '--rebase', '--autostash', 'origin', BRANCH], { must: false }).ok && busy()) git(['rebase', '--abort'], { must: false });
    }
    return { ok: true, op: 'answer', id: o.id, pushed: false, warning: 'saved here, not pushed yet' };
  });
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { let o; try { o = JSON.parse(await stdin()); } catch (e) { throw e instanceof Refused ? e : new Refused('stdin is not JSON'); } console.log(JSON.stringify(await pickOp(o))); }
  catch (e) { console.log(JSON.stringify({ ok: false, error: e.message })); process.exitCode = 1; }
}
