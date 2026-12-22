// Saves one note the owner wrote on the Hub. JSON on stdin: {op:"save", path:"…", text, base}
//   base = sha256 of the text it was opened with ("" for a new note): refused if the file is different by now.
// Private: the folder is git-ignored and stays on this PC (owner, 22 Dec). The version before is kept beside it in .old. Prints {ok, op, path} or {ok:false, error}.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO, Refused, gitIn, withLock } from './lib.mjs';

const DIR = 'docs/private/notes', MAX = 200 * 1024, NAME = /^docs\/private\/notes\/(?!(?:con|prn|aux|nul|com\d|lpt\d)\.md$)[A-Za-z0-9](?:[\w -]{0,78}[\w-])?\.md$/i;
const lf = (s) => s.replace(/\r\n?/g, '\n'), hash = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
/** Real folders inside the repo and a plain file: a link could lead anywhere. */
function place(p) {
  for (const d of ['docs', 'docs/private', DIR]) { const s = fs.lstatSync(path.join(REPO, d), { throwIfNoEntry: false }); if (s && !s.isDirectory()) throw new Refused(`${d} is not a plain folder`); }
  fs.mkdirSync(path.join(REPO, DIR), { recursive: true });
  if (path.relative(fs.realpathSync.native(REPO), fs.realpathSync.native(path.join(REPO, DIR))).replace(/\\/g, '/') !== DIR) throw new Refused('the notes folder leads outside the repo');
  const f = path.join(REPO, p), s = fs.lstatSync(f, { throwIfNoEntry: false }); if (s && !s.isFile()) throw new Refused('that note is not a plain file');
  const twin = fs.readdirSync(path.join(REPO, DIR)).find((x) => x.toLowerCase() === path.basename(p).toLowerCase()); if (twin && twin !== path.basename(p)) throw new Refused(`there is already a note called ${twin}`);
  return f;
}
export async function noteOp(o) {
  if (o?.op !== 'save') throw new Refused('op must be save');
  if (typeof o.path !== 'string' || !NAME.test(o.path) || !o.path.startsWith(`${DIR}/`) || !o.path.endsWith('.md')) throw new Refused('bad note name');
  if (typeof o.text !== 'string' || !o.text.trim()) throw new Refused('the note is empty');
  if (typeof o.base !== 'string' || !/^([0-9a-f]{64})?$/.test(o.base)) throw new Refused('bad base');
  const text = lf(o.text); if (text.includes('\0')) throw new Refused('the note is not plain text'); if (Buffer.byteLength(text) > MAX) throw new Refused('the note is over 200 KB');
  if (!gitIn(REPO)(['check-ignore', '-q', o.path], { must: false }).ok) throw new Refused('the notes folder is not private here (git would publish it)');
  fs.mkdirSync(path.join(REPO, 'docs', 'private'), { recursive: true });
  return withLock(path.join(REPO, 'docs', 'private', '.notes.lock'), async () => {
    const f = place(o.path), old = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null;
    if ((old === null ? '' : hash(lf(old))) !== o.base) throw new Refused(old === null ? 'the note is gone, so it was not saved' : o.base ? 'the note was changed by someone else since you opened it' : 'there is already a note with that name');
    if (old !== null) { const k = path.join(REPO, DIR, '.old'); fs.mkdirSync(k, { recursive: true }); fs.writeFileSync(path.join(k, path.basename(f)), old); }
    fs.writeFileSync(`${f}.tmp`, text); fs.renameSync(`${f}.tmp`, f); return { ok: true, op: 'save', path: o.path };
  });
}
async function input() { let n = 0; const all = []; for await (const c of process.stdin) { n += c.length; if (n > 2 << 20) throw new Refused('input too long'); all.push(c); } return Buffer.concat(all).toString('utf8'); }
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { let o; try { o = JSON.parse(await input()); } catch (e) { throw e instanceof Refused ? e : new Refused('stdin is not JSON'); } console.log(JSON.stringify(await noteOp(o))); }
  catch (e) { console.log(JSON.stringify({ ok: false, error: e.message })); process.exitCode = 1; }
}
