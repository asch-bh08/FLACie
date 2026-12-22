// Prints the open list as JSON: {groups:[{name, items:[{id,name,when,started}]}], open, done, recent:[{id,name,where,by}]} (recent = last finished first). Reads files only.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO } from './lib.mjs';
import { readPicks } from './pick.mjs';

const lines = (f) => fs.readFileSync(f, 'utf8').split(/\r?\n/);
export function readBoard(repo = REPO) {
  const docs = (f) => path.join(repo, 'docs', f), groups = [], seen = new Set();
  for (const l of lines(docs('BOARD.md'))) {
    const h = /^## (?:\d+\. )?(.*?) \(\d+\)$/.exec(l); if (h) { groups.push({ name: h[1], items: [] }); continue; }
    const m = /^\d+\. (.*?)( \(started\))? {2}\[([0-9a-z]+), (.*)\]$/.exec(l);
    if (m && groups.length) { groups.at(-1).items.push({ id: m[3], name: m[1], when: m[4], started: !!m[2] }); seen.add(m[3]); }
  }
  const open = lines(docs('QUEUE-OPEN.md')).map((l) => /^- \[([ ~?])\] \*\*([0-9a-z]+)\*\*(.*)$/.exec(l)).filter(Boolean);
  // an open ask the board file doesn't show yet is listed, never hidden
  const missing = open.filter((m) => !seen.has(m[2])).map((m) => ({ id: m[2], name: m[3].split('So:').at(-1).trim().slice(0, 200), when: '', started: m[1] === '~' }));
  if (missing.length) groups.push({ name: 'Not on the board yet', items: missing });
  const closed = lines(docs('QUEUE-DONE.md')).filter((l) => /^- \[x\]/.test(l));
  const recent = closed.slice(0, 20).map((l) => {
    const id = /^- \[x\] \*\*([0-9a-z]+)\*\*/.exec(l)?.[1], d = /\[DONE: (?:by ([\w-]{1,20}), )?([^\]]*)\]/.exec(l);
    return id && { id, name: l.split('So:').at(-1).replace(/\[DONE:[^\]]*\]/, '').trim().slice(0, 200), where: d?.[2].slice(0, 200) ?? null, by: d?.[1] ?? null };
  }).filter(Boolean);
  return { groups, open: open.length, done: closed.length, recent, picks: readPicks(repo) };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(JSON.stringify(readBoard()));
