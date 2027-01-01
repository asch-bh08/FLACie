// Adds the hooks for a chat of the owner to one settings.json, and takes them out again (4z8). squad/hooks/README.md says what they do.
//   node squad/setup/chat-hooks.mjs <settings.json> [--account <name>] [--remind] [--from <checkout>] [--dry] [--remove]
// --account  the name its messages are kept under (else: the account's config folder, else "app")
// --remind   also squad/hooks/unwritten.mjs, which repeats what nobody marked as written down
// --from     the checkout whose scripts the settings name; else the one this script is in (take one that stays, not a passing worktree)
// --dry      say what would change, change nothing
// Everything else in the file stays. Before a change, a copy is made beside it. Only the added and removed commands are printed: settings can hold secrets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OURS = /(\.claude\/hooks\/(team-part|keep-said)|squad\/hooks\/unwritten)\.mjs/;
const ours = (h) => typeof h?.command === 'string' && OURS.test(h.command.replaceAll('\\', '/'));
const EVENTS = ['SessionStart', 'UserPromptSubmit'];
class Refused extends Error {}
const object = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** What each event gets. */
export function wanted(from, { account, remind } = {}) {
  const at = (p) => `node "${path.resolve(from, p).replaceAll('\\', '/')}"`, h = (command) => ({ type: 'command', command, timeout: 10 });
  const also = remind ? [h(at('squad/hooks/unwritten.mjs'))] : [];
  return { SessionStart: [h(at('.claude/hooks/team-part.mjs')), ...also], UserPromptSubmit: [h(at('.claude/hooks/keep-said.mjs') + (account ? ` --account ${account}` : '')), ...also] };
}
/** The settings with our hooks set to `add` ({} = none), and the commands added and removed. Nothing to do: both lists empty, and the settings as they were. */
export function change(settings, add) {
  if (!object(settings)) throw new Refused('the file does not hold a JSON object');
  const out = structuredClone(settings), hooks = out.hooks ?? {}, had = [], will = [];
  if (!object(hooks)) throw new Refused('"hooks" is not an object');
  for (const event of new Set([...Object.keys(hooks), ...Object.keys(add)])) {
    const groups = hooks[event] ?? [];
    if (!Array.isArray(groups)) { if (EVENTS.includes(event)) throw new Refused(`"hooks.${event}" is not a list`); continue; }
    const kept = [];
    for (const g of groups) {
      const mine = Array.isArray(g?.hooks) ? g.hooks.filter(ours) : [];
      if (!mine.length) { kept.push(g); continue; }
      had.push(...mine.map((h) => `${event}: ${h.command}`));
      const rest = g.hooks.filter((h) => !ours(h)); if (rest.length) kept.push({ ...g, hooks: rest });
    }
    if (add[event]) { kept.push({ hooks: add[event] }); will.push(...add[event].map((h) => `${event}: ${h.command}`)); }
    if (kept.length) hooks[event] = kept; else if (groups.length) delete hooks[event];
  }
  const added = will.filter((x) => !had.includes(x)), removed = had.filter((x) => !will.includes(x));
  if (!added.length && !removed.length && had.length === will.length) return { settings, added, removed, same: true };
  if (Object.keys(hooks).length) out.hooks = hooks; else if (had.length) delete out.hooks;
  return { settings: out, added, removed, same: false };
}
function backup(file) {
  const d = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  for (let i = 0; ; i++) {
    const to = `${file}.bak-chat-hooks-${d}${i ? `-${i}` : ''}`;
    try { fs.copyFileSync(file, to, fs.constants.COPYFILE_EXCL); return to; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
function args(argv) {
  const o = { files: [] };
  for (let i = 0; i < argv.length; i++) {
    const m = /^--(account|from|dry|remove|remind)$/.exec(argv[i]);
    if (m && (m[1] === 'account' || m[1] === 'from')) { o[m[1]] = argv[++i]; if (!o[m[1]]) throw new Refused(`--${m[1]} needs a value`); }
    else if (m) o[m[1]] = true;
    else if (argv[i].startsWith('--')) throw new Refused(`not known: ${argv[i]}`);
    else o.files.push(argv[i]);
  }
  if (o.files.length !== 1) throw new Refused('use: chat-hooks.mjs <settings.json> [--account <name>] [--remind] [--from <checkout>] [--dry] [--remove]');
  if (o.account && !/^[a-z0-9][a-z0-9_-]{0,30}$/i.test(o.account)) throw new Refused('--account: letters, digits, - and _ only');
  return o;
}
function main(argv) {
  const o = args(argv), from = path.resolve(o.from ?? fileURLToPath(new URL('../..', import.meta.url)));
  let file = path.resolve(o.files[0]);
  const there = fs.existsSync(file);
  if (there) file = fs.realpathSync(file);   // (a link stays a link)
  const text = there ? fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '') : '';
  let now; try { now = text.trim() ? JSON.parse(text) : {}; } catch { throw new Refused(`${file} is not valid JSON: left as it is`); }
  const add = o.remove ? {} : wanted(from, o);
  if (!o.remove) {
    if (/["$`]/.test(from)) throw new Refused(`a path with a quote, $ or backtick cannot stand in a command: ${from}`);
    for (const p of ['.claude/hooks/team-part.mjs', '.claude/hooks/keep-said.mjs', 'squad/hooks/unwritten.mjs']) if (!fs.existsSync(path.join(from, p))) throw new Refused(`no ${p} in ${from}`);
  }
  const r = change(now, add);
  if (!o.remove && /\b(save-said|chat-start)\.mjs/.test(text)) console.log('Note: this file also names save-said.mjs or chat-start.mjs, which do the same work: take those lines out by hand, or it happens twice.');
  if (r.same) return console.log(`Nothing to change in ${file}`);
  for (const x of r.removed) console.log(`- ${x}`);
  for (const x of r.added) console.log(`+ ${x}`);
  if (o.dry) return console.log(`--dry: ${file} is unchanged`);
  const kept = there ? backup(file) : null, tmp = `${file}.tmp-${process.pid}`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, `${JSON.stringify(r.settings, null, 2)}\n`, { mode: there ? fs.statSync(file).mode : 0o600 });
  fs.renameSync(tmp, file);
  console.log(`${file} written${kept ? `; as it was: ${kept}` : ' (new file)'}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { if (!(e instanceof Refused)) throw e; console.error(e.message); process.exitCode = 1; }
}
