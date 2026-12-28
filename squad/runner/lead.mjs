// The managing chat is not an account: it has no runner. Its helpers are read from the chat's own folder on the PC of the main checkout, names and last words only (4t0).
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const HOUR = 36e5, line = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n), stat = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const list = (d) => { try { return fs.readdirSync(d); } catch { return []; } };
/** The last thing it said, from the end of the file only: these files can be hundreds of MB. */
function last(file, bytes = 200_000) {
  let fd; try { fd = fs.openSync(file, 'r'); const { size } = fs.fstatSync(fd), from = Math.max(0, size - bytes), b = Buffer.alloc(size - from); fs.readSync(fd, b, 0, b.length, from);
    for (const l of b.toString('utf8').split('\n').reverse()) { if (!l.includes('"assistant"')) continue; let c; try { c = JSON.parse(l).message?.content; } catch { continue; } const t = Array.isArray(c) && c.find((x) => x.type === 'text' && x.text?.trim())?.text; if (t) return t; }
  } catch { /* gone or being written */ } finally { if (fd !== undefined) fs.closeSync(fd); } return null;
}
/** `repo`: the main checkout. Null when no managing chat was busy there in the last hours. `secret` says which words must not leave the PC. */
export function lead(repo, { home = os.homedir(), now = Date.now(), secret = () => false } = {}) {
  const dir = path.join(home, '.claude/projects', String(repo).replace(/[^A-Za-z0-9]/g, '-'));
  const chat = list(dir).filter((f) => f.endsWith('.jsonl')).map((f) => ({ id: f.slice(0, -6), at: stat(path.join(dir, f)) })).sort((a, b) => b.at - a.at)[0]; if (!chat || now - chat.at > 12 * HOUR) return null;
  const sub = path.join(dir, chat.id, 'subagents'), helpers = [];
  for (const f of list(sub).filter((x) => /^agent-[\w-]+\.meta\.json$/.test(x))) {
    const id = f.slice(0, -10), log = path.join(sub, `${id}.jsonl`), at = stat(log); let m; try { m = JSON.parse(fs.readFileSync(path.join(sub, f), 'utf8')); } catch { continue; }
    const done = m.finished === true || now - at > HOUR / 2; if (!at || now - at > (done ? HOUR / 6 : HOUR / 2)) continue;   // a finished one stays ten minutes, as with the accounts
    const said = last(log), name = line(m.description, 60) || 'Helper'; helpers.push({ id, name: secret(name) ? 'Helper' : name, at: new Date(at).toISOString(), last: said ? (secret(said) ? '(hidden)' : line(said, 160)) : null, done });
  }
  return { at: new Date(chat.at).toISOString(), helpers: helpers.sort((a, b) => a.at.localeCompare(b.at)).slice(-8) };
}
