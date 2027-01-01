// What the owner said in a chat and nobody has written down yet (4z8). keep-said.mjs keeps every message privately; this one reminds until each is on the list.
//   As a hook (settings in README.md): SessionStart: what any chat left open; UserPromptSubmit: what this chat left open. Silent when there is nothing, always exit 0.
//   node squad/hooks/unwritten.mjs list                 all of them, with their key
//   node squad/hooks/unwritten.mjs done <key...|all>    written down, or nothing to write down (a question, a thank you)
// By itself: a message whose words stand in docs/private/ASKS.md (log-ask.py puts them there) counts as written down.
// The marks stand beside the private file of keep-said.mjs, outside every checkout, and hold keys only.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handoff, input, project, words } from '../../.claude/hooks/keep-said.mjs';

const ME = `node "${fileURLToPath(import.meta.url).replaceAll('\\', '/')}"`;   // (whole path: a chat may stand in any folder)
const LIMIT = 4000, MOST = 5, CUT = 160, LONG = 40, JUST_NOW = 60_000;
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const flat = (s) => s.replace(/\s+/g, ' ').trim();
/** Every account's file of keep-said.mjs (and the one all shared before 1 Jan), and where the marks stand. null: no private place. */
export function places(env = process.env) {
  if (env.SAID_FILE) return { files: [env.SAID_FILE], marks: path.join(path.dirname(env.SAID_FILE), 'said-written.txt') };
  const hand = handoff(env), state = path.join(hand, 'squad', 'state'); if (!fs.existsSync(hand)) return null;
  let names = []; try { names = fs.readdirSync(state); } catch { /* none yet */ }
  return { files: [path.join(hand, 'private', 'said.jsonl'), ...names.map((n) => path.join(state, n, 'said.jsonl'))], marks: path.join(hand, 'private', 'said-written.txt') };
}
export const key = (x) => createHash('sha256').update(`${x.at}|${x.chat}|${x.text}`).digest('hex').slice(0, 8);
/** Whether the asks hold these words. Short ones ("yes") only as a whole quote: they stand inside other sentences too. */
export const inAsks = (text, asks) => { const t = flat(text); return asks.includes(`"${t}"`) || (t.length >= LONG && asks.includes(t)); };
/** The messages not written down yet, oldest first. */
export function open(where, asks = '') {
  const done = new Set(read(where.marks).split(/\s+/)), a = flat(asks), l = [];
  for (const line of where.files.flatMap((f) => read(f).split('\n'))) {
    let x; try { x = JSON.parse(line); } catch { continue; }
    if (typeof x?.text === 'string' && !done.has(key(x)) && !inAsks(x.text, a)) l.push({ ...x, key: key(x) });
  }
  return l.sort((a, b) => String(a.at).localeCompare(String(b.at)));
}
const asksOf = (cwd) => [...new Set([project(cwd), process.env.SQUAD_MAIN || 'C:/FLACie'])].filter(Boolean).map((d) => read(path.join(d, 'docs/private/ASKS.md'))).join('\n');
const line = (x, cut) => { const t = [...flat(x.text)]; return `${x.key}  ${String(x.at).slice(0, 16).replace('T', ' ')}  ${t.length > cut ? `${t.slice(0, cut).join('')}...` : t.join('')}`; };

async function hook() {
  const j = await input(), where = project(j.cwd) && places(); if (!where) return;
  const now = words(j.prompt), chat = String(j.session_id ?? '').slice(0, 8), start = j.hook_event_name === 'SessionStart';
  if (!start && !now) return;   // (Claude Code's own message, not the owner's)
  // keep-said.mjs runs at the same moment: the message being sent now is not late yet.
  const l = open(where, asksOf(j.cwd)).filter((x) => start || (x.chat === chat && !(x.text === now && Date.now() - Date.parse(x.at) < JUST_NOW)));
  if (!l.length) return;
  const more = l.length > MOST ? `\n(and ${l.length - MOST} older: ${ME} list)` : '';
  const out = `The owner said this ${start ? 'in an earlier chat' : 'earlier in this chat'} and it is not marked as written down. An ask, decision or "no": check the open list, log it if it is missing. Then, or when there is nothing to write down: ${ME} done <key...>\n${l.slice(-MOST).map((x) => line(x, CUT)).join('\n')}${more}\n`;
  await new Promise((ok) => process.stdout.write(out, ok));
}
function byHand([cmd, ...keys]) {
  const where = places(); if (!where) { console.error('no private place on this PC'); return 1; }
  const l = open(where, asksOf(process.cwd()));
  if (cmd === 'list') { console.log(l.length ? l.map((x) => line(x, 400)).join('\n') : 'everything is written down'); return 0; }
  const all = keys.length === 1 && keys[0] === 'all', hit = l.filter((x) => all || keys.includes(x.key)).map((x) => x.key);
  if (cmd !== 'done' || !keys.length) { console.error('use: unwritten.mjs list | done <key...|all>'); return 2; }
  if (hit.length) { fs.mkdirSync(path.dirname(where.marks), { recursive: true }); fs.appendFileSync(where.marks, `${hit.join('\n')}\n`, { mode: 0o600 }); }
  const not = all ? [] : keys.filter((k) => !hit.includes(k));
  console.log(`${hit.length} marked, ${l.length - hit.length} still open${not.length ? `; not open: ${not.join(' ')}` : ''}`); return not.length ? 1 : 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length > 2) process.exitCode = byHand(process.argv.slice(2));
  else if (!process.env.SQUAD_ACCOUNT) {   // (the squad's own chats: the runner and the Hub see to it)
    setTimeout(() => process.exit(0), LIMIT);
    try { await hook(); } catch { /* never in the way of a chat */ }
    process.exit(0);
  }
}
