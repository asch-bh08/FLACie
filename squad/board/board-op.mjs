// One edit to the open list, read as JSON on stdin:
//   {op:"done",id,where,by}   (an account finished it: where = commit, live/beta)
//   {op:"add",text}  {op:"edit",id,text}  {op:"drop",id}  {op:"reorder",id,before}   (before: an id in the same group; null = last in its group)
//   {op:"recheck",items:[{id,fine:"<proof>"} or {id,reopen:"<what is left, the cause, what counts as proof>"}]}   (4k0: done lines looked at again)
// add/drop go through log-ask.py / close-ask.py. edit/reorder are kept in docs/board-edits.json, which the board.py in this folder honours.
// Prints one line of JSON: {ok, op, id, pushed} or {ok:false, error}. The text ends up in a PUBLIC repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRANCH, HERE, ID, REPO, Refused, clean, gitIn, run, sleep, stdin, withLock } from './lib.mjs';

const git = gitIn(REPO), HANDOFF = path.resolve(process.env.SQUAD_HANDOFF || 'C:/FLACie-handoff');
const PY = process.env.SQUAD_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const FILES = ['docs/BOARD.md', 'docs/QUEUE-OPEN.md', 'docs/QUEUE-DONE.md', 'docs/board-edits.json'];
const at = (f) => path.join(REPO, f), read = (f) => fs.readFileSync(at(f), 'utf8');
const files = () => FILES.filter((f) => fs.existsSync(at(f)));
const py = (script, args = [], env) => run(PY, [path.join(HANDOFF, script), ...args], { cwd: REPO, env });

const order = (id) => Number(id[0]) * 260 + (id.charCodeAt(1) - 97) * 10 + Number(id[2]);
/** 3x3 -> 3x4, 3x9 -> 3y0, 3z9 -> 4a0. */
export function bump(id) {
  const n = order(id) + 1;
  if (n >= 2600) throw new Refused('no free id left');
  return `${Math.floor(n / 260)}${String.fromCharCode(97 + Math.floor((n % 260) / 10))}${n % 10}`;
}
/** The id after the highest one ever used (open or done). */
export function nextId(...texts) {
  const used = texts.flatMap((t) => [...t.matchAll(/^- \[.\] \*\*(\d[a-z]\d)[a-z]?\*\*/gm)].map((m) => m[1])).sort();
  return used.length ? bump(used.at(-1)) : '1a0';
}
const isOpen = (id) => new RegExp(`^- \\[[ ~?]\\] \\*\\*${id}\\*\\*`, 'm').test(read('docs/QUEUE-OPEN.md'));

/** Board order per group, as board.py last wrote it: [[id, ...], ...]. */
function boardGroups() {
  const g = [];
  for (const l of read('docs/BOARD.md').split(/\r?\n/)) {
    if (l.startsWith('## ')) g.push({ name: l.replace(/^## (?:\d+\. )?/, '').replace(/ \(\d+\)$/, ''), ids: [] });
    const m = /^\d+\. .* {2}\[([0-9a-z]+), .*\]$/.exec(l); if (m && g.length) g.at(-1).ids.push(m[1]);
  }
  return g;
}

/** A private index, so a commit made with it holds the board files and nothing another account has staged. */
function privateIndex(fn) {
  const real = path.resolve(REPO, git(['rev-parse', '--git-path', 'index']).out.trim());
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'squad-board-')), idx = path.join(dir, 'index');
  try {
    if (fs.existsSync(real)) fs.copyFileSync(real, idx);   // (a copy keeps the file times, so git needn't re-read the whole checkout)
    const env = { GIT_INDEX_FILE: idx };
    git(['read-tree', '--reset', 'HEAD'], { env });
    return fn(env);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    for (let i = 0; i < 10 && !git(['reset', '-q', '--', ...files()], { must: false }).ok; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
  }
}
function commitBoard(message) {
  return privateIndex((env) => {
    git(['add', '--', ...files()], { env });
    if (git(['diff', '--cached', '--quiet'], { env, must: false }).ok) return false;
    git(['commit', '-qm', message], { env }); return true;
  });
}

/** Two adds from two computers can pick one id: ours (found by its text) takes the next free one. */
function fixTwin(id, text) {
  const o = read('docs/QUEUE-OPEN.md'), rows = o.split(/\r?\n/), all = [...(o + '\n' + read('docs/QUEUE-DONE.md')).matchAll(new RegExp(`^- \\[.\\] \\*\\*${id}\\*\\*`, 'gm'))];
  if (all.length < 2) return id;
  const i = rows.findIndex((l) => l.startsWith(`- [ ] **${id}**`) && l.endsWith(`So: ${text}`)); if (i < 0) return id;
  const n = nextId(o, read('docs/QUEUE-DONE.md'));
  rows[i] = rows[i].replace(`**${id}**`, () => `**${n}**`); fs.writeFileSync(at('docs/QUEUE-OPEN.md'), rows.join('\n'));
  return n;
}

const pushed = () => git(['fetch', '-q', 'origin', BRANCH], { must: false }).ok && git(['merge-base', '--is-ancestor', 'HEAD', 'FETCH_HEAD'], { must: false }).ok;
async function push(state) {
  if (pushed()) return true;   // log-ask.py and close-ask.py push by themselves
  const attrs = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'squad-attr-')), 'attributes');
  fs.writeFileSync(attrs, FILES.map((f) => `${f} merge=squadboard\n`).join(''));
  const q = (p) => `"${p.replace(/\\/g, '/')}"`;
  const merge = ['-c', `core.attributesFile=${attrs}`, '-c', `merge.squadboard.driver=${q(process.execPath)} ${q(path.join(HERE, 'merge-driver.mjs'))} %O %A %B`];
  try {
    for (let i = 0; i < 5; i++) {
      if (git(['push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`], { must: false }).ok) return true;
      if (i) await sleep(300 + Math.random() * 1200);
      const r = git([...merge, 'pull', '-q', '--rebase', '--autostash', 'origin', BRANCH], { must: false });
      if (!r.ok) { if (rebasing()) git(['rebase', '--abort'], { must: false }); state.why = r.err.trim().slice(-300); continue; }
      if (state.op === 'add') state.id = fixTwin(state.id, state.text);
      py('board.py'); commitBoard(`Board: regenerated (${state.id})`);
    }
    return false;
  } finally { fs.rmSync(path.dirname(attrs), { recursive: true, force: true }); }
}
const rebasing = () => ['rebase-merge', 'rebase-apply', 'MERGE_HEAD'].some((f) => fs.existsSync(path.resolve(REPO, git(['rev-parse', '--git-path', f]).out.trim())));

function check() {
  const branch = git(['branch', '--show-current']).out.trim();
  if (branch !== BRANCH) throw new Refused(`the board checkout is on "${branch}", not ${BRANCH}`);
  if (rebasing()) throw new Refused('the board checkout is in the middle of a merge or rebase, try again');
  // the python tools name their checkout themselves: it must be this one
  const m = /p = r"(.+)[\\/]docs[\\/]QUEUE-OPEN\.md"/.exec(fs.readFileSync(path.join(HANDOFF, 'log-ask.py'), 'utf8'));
  const real = (p) => { try { return fs.realpathSync.native(p).toLowerCase(); } catch { return p.toLowerCase(); } };
  if (!m || real(m[1]) !== real(REPO)) throw new Refused('log-ask.py works on another checkout: set SQUAD_REPO to the main one');
}
function saveEdit(change) {
  if (!fs.readFileSync(path.join(HANDOFF, 'board.py'), 'utf8').includes('board-edits.json')) throw new Refused('copy squad/board/board.py over the handoff folder\'s board.py first: the old one ignores edits');
  const f = at('docs/board-edits.json'), e = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
  e.names ??= {}; e.order ??= {}; change(e);
  fs.writeFileSync(f, JSON.stringify(e, null, 1) + '\n');
}

/** Done lines looked at again (4k0): fine = marked done with what proves it; reopen = back on the open list with the reason, its old line behind it. */
export function recheck(open, done, items, when) {
  const o = open.split(/\r?\n/), d = done.split(/\r?\n/), top = o.findIndex((l) => l.startsWith('## Queue')); if (top < 0) throw new Refused('no Queue heading in the open list');
  for (const { id, fine, reopen } of items) {
    const at = d.findIndex((l) => new RegExp(`^- \\[.\\] \\*\\*${id}\\b`).test(l)); if (at < 0) throw new Refused(`${id} is not on the done list`);
    const [, head, rest] = /^- \[.\] \*\*([^*]+)\*\*\s*(.*)$/.exec(d[at]);
    if (fine) d[at] = `- [x] **${head}** [checked ${when}, 4k0: ${fine}] ${rest}`;
    else { d.splice(at, 1); o.splice(top + 1, 0, `- [ ] **${id}** (reopened, ${when}): So: ${reopen} [before: ${head === id ? '' : head + ' '}${rest}]`); }
  }
  return [o.join('\n'), d.join('\n')];
}

export async function boardOp(o) {
  const op = o?.op, state = { op };
  if (op === 'recheck') {
    if (!Array.isArray(o.items) || !o.items.length || o.items.length > 40) throw new Refused('items: 1 to 40 of them');
    const items = o.items.map((x) => { if (!ID.test(x?.id || '') && x?.id !== '0y') throw new Refused(`bad id ${x?.id}`); if (!x.fine === !x.reopen) throw new Refused(`${x.id}: fine or reopen, with a reason`);
      return x.fine ? { id: x.id, fine: clean(x.fine, 700).replace(/[[\]]/g, '') } : { id: x.id, reopen: clean(x.reopen, 1500).replace(/[[\]]/g, '') }; });
    if (new Set(items.map((x) => x.id)).size !== items.length) throw new Refused('an ask is in there twice');
    return withLock(path.join(path.resolve(REPO, git(['rev-parse', '--git-common-dir']).out.trim()), 'squad-board.lock'), async () => {
      check(); state.id = items.map((x) => x.id).join(' ');
      const [a, b] = recheck(read('docs/QUEUE-OPEN.md'), read('docs/QUEUE-DONE.md'), items, new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }));
      fs.writeFileSync(at('docs/QUEUE-OPEN.md'), a); fs.writeFileSync(at('docs/QUEUE-DONE.md'), b);
      py('board.py'); const n = items.filter((x) => x.fine).length; commitBoard(`Queue: ${items.length} done asks looked at again (4k0), ${n} fine, ${items.length - n} reopened`);
      return { ok: true, op, fine: n, reopened: items.length - n, pushed: await push(state) };
    });
  }
  if (!['add', 'edit', 'drop', 'reorder', 'done'].includes(op)) throw new Refused('op must be add, edit, drop, reorder or done');
  if (op !== 'add') { if (typeof o.id !== 'string' || !ID.test(o.id)) throw new Refused('bad id'); state.id = o.id; }
  if (op === 'add' || op === 'edit') state.text = clean(o.text);
  const where = op === 'done' ? clean(o.where, 200).replace(/[[\]]/g, '') : null, by = op === 'done' && o.by ? String(o.by) : null;
  if (by && !/^[\w-]{1,20}$/.test(by)) throw new Refused('bad account name');
  const before = op === 'reorder' ? (o.before ?? null) : null;
  if (before !== null && (typeof before !== 'string' || !ID.test(before))) throw new Refused('bad before id');

  const lock = path.join(path.resolve(REPO, git(['rev-parse', '--git-common-dir']).out.trim()), 'squad-board.lock');
  return withLock(lock, async () => {
    check();
    if (op !== 'add' && !isOpen(state.id)) throw new Refused(`${state.id} is not an open ask`);
    if (op === 'add') {
      // counted over the newest list there is, not only this computer's; a number that is refused all the same is stepped over. log-ask.py refuses one that
      // another computer took, without always bringing that list in, so the same number was tried five times (25 Dec)
      for (let i = 0, not = null; ; i++) {
        const far = git(['fetch', '-q', 'origin', BRANCH], { must: false }).ok ? FILES.slice(1, 3).map((f) => git(['show', `FETCH_HEAD:${f}`], { must: false }).out ?? '') : [];
        const n = nextId(read('docs/QUEUE-OPEN.md'), read('docs/QUEUE-DONE.md'), ...far); state.id = not && order(n) <= order(not) ? bump(not) : n;
        try { privateIndex((env) => py('log-ask.py', [state.id, state.text, state.text], env)); break; } catch (e) { if (i > 20 || !/is taken already/.test(e.message)) throw e; not = state.id; }
      }
    } else if (op === 'done') {
      privateIndex((env) => py('close-ask.py', [state.id, `${by ? `by ${by}, ` : ''}${where}`], env));
    } else if (op === 'drop') {
      privateIndex((env) => py('close-ask.py', [state.id, 'dropped by the owner'], env));
    } else {
      saveEdit((e) => {
        if (op === 'edit') { e.names[state.id] = state.text; return; }
        const g = boardGroups().find((x) => x.ids.includes(state.id));
        if (!g) throw new Refused(`${state.id} is not on the board`);
        if (before === state.id) throw new Refused('an ask can not go before itself');
        if (before && !g.ids.includes(before)) throw new Refused(`${before} is in another group: an ask moves within its own`);
        const ids = g.ids.filter((x) => x !== state.id); ids.splice(before ? ids.indexOf(before) : ids.length, 0, state.id);
        e.order[g.name] = ids;
      });
      py('board.py'); commitBoard(`Board: ${state.id} ${op === 'edit' ? 'renamed' : 'moved'}`);
    }
    const ok = await push(state);
    return { ok: true, op, id: state.id, pushed: ok, ...(ok ? {} : { warning: `saved here, not pushed yet: ${state.why || 'push refused'}` }) };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { let o; try { o = JSON.parse(await stdin()); } catch (e) { throw e instanceof Refused ? e : new Refused('stdin is not JSON'); } console.log(JSON.stringify(await boardOp(o))); }
  catch (e) { console.log(JSON.stringify({ ok: false, error: e.message })); process.exitCode = 1; }
}
