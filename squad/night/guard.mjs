// What a local model says is not trusted: it may fill the one file its job names, and nothing else.
import fs from 'node:fs'; import path from 'node:path';

const no = (m) => { throw new Error(m); };
/** The job's file as a clean path inside the repo, or an error. Plain names only: no "..", drive, "~1" short name, dot folder (.git, .github) or trailing dot. */
export function allowed(file) {
  const parts = String(file ?? '').split('/');
  if (typeof file !== 'string' || file.length > 200 || !parts.every((p) => /^\w(?:[\w.-]*[\w-])?$/.test(p) && !p.includes('..'))) no(`not a plain path inside the repo: ${String(file).slice(0, 80)}`);
  if (parts.length < 2 || parts[0].toLowerCase() === 'squad') no(`nothing may be written there: ${file}`);
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(parts.at(-1).split('.')[0])) no(`not a file name: ${file}`);
  return parts.join('/');
}
/** Writes the file under root. A link anywhere on the way is refused. */
export function put(root, file, text) {
  const parts = allowed(file).split('/'), name = parts.pop(); let at = fs.realpathSync(root);
  const look = (p) => { try { return fs.lstatSync(p); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  for (const p of parts) { at = path.join(at, p); const s = look(at); if (!s) fs.mkdirSync(at); else if (s.isSymbolicLink() || !s.isDirectory()) no(`a link or a file is in the way: ${file}`); }
  at = path.join(at, name); const s = look(at); if (s && (!s.isFile() || s.nlink > 1)) no(`a link is in the way: ${file}`);
  fs.writeFileSync(at, text); return at;
}
/** The file's text out of an answer: one "FILE: <path>" line that names the job's file, then one block of code. */
export function read(answer, file, most = 40000) {
  const s = String(answer).replace(/^[\s\S]*<\/think>/, '').replace(/\r\n/g, '\n'), named = [...s.matchAll(/^[ \t*#`]*FILE:[ \t*`]*(.+?)[ \t*`]*$/gm)];
  if (!named.length) no(`The answer must begin with the line "FILE: ${file}", then one block of code with the whole file.`);
  const other = named.find((m) => m[1] !== file); if (other) no(`Refused: the answer names ${other[1].slice(0, 80)}. Only ${file} may be written.`);
  if (named.length > 1) no('The answer must hold the file once, with one FILE line.');
  const code = /^```[^\n]*\n([\s\S]*?)^```[ \t]*$/m.exec(s.slice(named[0].index))?.[1];
  if (!code?.trim()) no('There is no complete block of code after the FILE line.');
  if (/[^\P{C}\n\t]/u.test(code)) no('The file holds characters that cannot be seen. Write them as plain text.');
  if (code.length > most) no(`The file is too long: ${code.length} letters, at most ${most}.`);
  return code;
}
