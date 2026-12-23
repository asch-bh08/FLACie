// One checklist per task, so nothing is ticked off half done and the phone never falls behind (3y9).
//   node task.mjs start <id> "<part>" "<part>" ...            every part of what was asked, in your own words
//   node task.mjs start <id> --small "<part>" ...           the fast lane (4b5): one control, one row, one page's layout; two checks at the end, not six
//   node task.mjs add <id> "<part>"                            a part found on the way
//   node task.mjs tick <id> <number> web|phone "<proof>"       a test name, a walk or what you saw. Not needed there: "none: <why>"
//   node task.mjs show <id>        node task.mjs waiting       waiting = web finished, phone not
// The file is docs/tasks/<id>.json: commit it with the work, so another account can carry on. It is public: never the owner's words.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { HERE, ID, Refused, clean, cli } from './lib.mjs';

export const SIDES = ['web', 'phone'];
/** Every task ends with these, whatever it is. */
export const ALWAYS = [
  'Hard cases: empty, slow, offline, an error, very long names',
  'Fits: the smallest phone, big text, a tablet or fold, a wide window',
  'Not slower than before, opening and scrolling',
  'As good as the best app at this one thing: name the app, what it does better, and what closed the gap',
  'One step better than asked, inside this task (a new look goes to a pick)',
  'Fresh eyes: a helper who did not build it used it like the owner would, and what it found is fixed',
];
export const SMALL = ['Fits: the smallest phone, big text and a wide window', 'Seen with your own eyes on web and phone, before and after'];
export const root = () => path.resolve(process.env.SQUAD_WORKTREE || path.join(HERE, '..', '..'));
const file = (id, at = root()) => path.join(at, 'docs/tasks', `${id}.json`);
export function readTask(id, at) { try { const t = JSON.parse(fs.readFileSync(file(id, at), 'utf8')); return Array.isArray(t.parts) ? t : null; } catch { return null; } }
export const count = (t) => ({ of: t.parts.length, web: t.parts.filter((p) => p.web).length, phone: t.parts.filter((p) => p.phone).length });
/** What still stands open, one line each. */
export const gaps = (t) => t.parts.flatMap((p, i) => SIDES.filter((s) => !p[s]).map((s) => `${i + 1}. ${p.name}: ${s}`));
export function waiting(at = root()) {
  let f = []; try { f = fs.readdirSync(path.join(at, 'docs/tasks')); } catch { }
  return f.map((x) => /^(.*)\.json$/.exec(x)?.[1]).filter((id) => ID.test(id ?? '')).map((id) => ({ id, t: readTask(id, at) })).filter((x) => x.t && !x.t.done).map((x) => ({ id: x.id, ...count(x.t) })).filter((c) => c.web === c.of && c.phone < c.of);
}
const save = (id, t) => { fs.mkdirSync(path.dirname(file(id)), { recursive: true }); fs.writeFileSync(file(id), JSON.stringify(t, null, 1) + '\n'); };
export const finish = (id) => { const t = readTask(id); if (t) save(id, { ...t, done: true }); };
export function proof(text) {
  const p = clean(text, 200), none = /^none:\s*(.*)$/i.exec(p);
  if (none ? none[1].length < 10 : p.length < 8) throw new Refused(none ? 'say why it is not needed there: "none: <why>"' : 'say how it was proven: the test, the walk or what you saw');
  if (/^(done|works|ok|later|todo|tested|not yet)\b.{0,12}$/i.test(p) || /\b(later|not yet|untested|next beta|todo)\b/i.test(none?.[1] ?? '')) throw new Refused('that is not a proof: name the test, the walk or what you saw');
  return p;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const [op, id, ...a] = process.argv.slice(2);
  if (op === 'waiting') { console.log(waiting().map((w) => `${w.id}: web done, phone ${w.phone} of ${w.of}`).join('\n') || 'no phone half is waiting'); return 0; }
  if (!['start', 'add', 'tick', 'show'].includes(op) || !ID.test(id || '')) throw new Refused('use: start <id> [--small] "<part>"... | add <id> "<part>" | tick <id> <number> web|phone "<proof>" | show <id> | waiting');
  let t = readTask(id);
  if (op === 'start') {
    const small = a[0] === '--small'; if (small) a.shift(); if (small && a.length > 5) throw new Refused('more than five parts is not a small one: start it without --small');
    if (t) throw new Refused(`${id} has its checklist already: task.mjs show ${id}`); if (!a.length) throw new Refused('name every part of what was asked');
    t = { parts: [...a.map((x) => clean(x, 200)), ...(small ? SMALL : ALWAYS)].map((name) => ({ name, web: null, phone: null })) }; save(id, t);
  } else if (!t) throw new Refused(`${id} has no checklist yet: task.mjs start ${id} "<part>" ...`);
  if (op === 'add') { t.parts.push(...a.map((x) => ({ name: clean(x, 200), web: null, phone: null }))); save(id, t); }
  if (op === 'tick') { const p = t.parts[Number(a[0]) - 1]; if (!p || !SIDES.includes(a[1])) throw new Refused('use: tick <id> <number> web|phone "<proof>"'); p[a[1]] = proof(a.slice(2).join(' ')); save(id, t); }
  const c = count(t); console.log(`${id}: web ${c.web} of ${c.of}, phone ${c.phone} of ${c.of}`);
  if (op !== 'tick') console.log(t.parts.map((p, i) => `${i + 1}. [web ${p.web ? 'x' : ' '}] [phone ${p.phone ? 'x' : ' '}] ${p.name}`).join('\n'));
  return 0;
});
