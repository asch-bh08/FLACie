// Prints the project's notes as JSON: {notes:[{path, title, md, at, cut}], left}. For the Hub's Brain page. Reads files only.
// Git-tracked .md files, plus the owner's own notes from the Hub (docs/private/notes, only on this PC, never in the public repo: private:true). Nothing else of docs/private. Newest first; a note over 200 KB is cut (cut:true) and `left` counts what did not fit in 3 MB.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(process.env.SQUAD_REPO || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..'));
const SPEC = [':(glob)CLAUDE.md', ':(glob)docs/*.md', ':(glob)docs/waves/*.md', ':(glob)squad/**/*.md'];
const OWN = 'docs/private/notes';
export const NOTE_MAX = 200 * 1024, ALL_MAX = 3 * 1024 * 1024;

export function readNotes(repo = REPO, noteMax = NOTE_MAX, allMax = ALL_MAX) {
  const git = (...a) => {
    const r = spawnSync('git', ['-c', 'core.quotepath=off', ...a], { cwd: repo, encoding: 'utf8', windowsHide: true, maxBuffer: 64 << 20 });
    if (r.status !== 0) throw new Error(`git ${a[0]} failed: ${(r.stderr || r.error?.message || '').trim().slice(0, 200)}`);
    return r.stdout;
  };
  const files = git('ls-files', '-z', '--', ...SPEC).split('\0').filter((p) => p && !/^docs\/private(\/|$)/i.test(p));
  const at = new Map(); // when each was last committed: file times mean nothing in a fresh worktree
  let t = 0;
  for (const l of git('log', '-n', '4000', '--format=@%ct', '--name-only', '--', ...SPEC).split('\n')) {
    if (l.startsWith('@')) t = Number(l.slice(1)); else if (l && !at.has(l)) at.set(l, t);
  }
  files.sort((a, b) => (at.get(b) ?? 0) - (at.get(a) ?? 0));
  const notes = []; let room = allMax, left = 0;
  for (const p of files) {
    const f = path.join(repo, p);
    if (!fs.lstatSync(f, { throwIfNoEntry: false })?.isFile()) continue; // gone, or a link that could point outside the repo
    const raw = fs.readFileSync(f), cut = raw.length > noteMax;
    const md = raw.subarray(0, noteMax).toString('utf8').replace(/\uFFFD+$/, '').replace(/\r\n/g, '\n');
    const n = { path: p, title: (/^#{1,3}\s+(.+)$/m.exec(md)?.[1] ?? path.basename(p, '.md')).replace(/[*_`]/g, '').trim().slice(0, 200), md, at: at.has(p) ? new Date(at.get(p) * 1000).toISOString() : null, cut };
    const size = Buffer.byteLength(JSON.stringify(n)) + 1;
    if (size > room) { left++; continue; }
    room -= size; notes.push(n);
  }
  const own = path.join(repo, OWN); let mine = []; try { if (fs.lstatSync(own).isDirectory()) mine = fs.readdirSync(own).filter((f) => f.endsWith('.md')); } catch { /* none written yet */ }
  for (const f of mine) {
    const s = fs.lstatSync(path.join(own, f)); if (!s.isFile() || s.size > noteMax) continue;
    const md = fs.readFileSync(path.join(own, f), 'utf8').replace(/\r\n/g, '\n'); notes.unshift({ path: `${OWN}/${f}`, title: (/^#{1,3}\s+(.+)$/m.exec(md)?.[1] ?? path.basename(f, '.md')).replace(/[*_`]/g, '').trim().slice(0, 200), md, at: s.mtime.toISOString(), cut: false, private: true });
  }
  return { notes, left };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) process.stdout.write(JSON.stringify(readNotes()));
