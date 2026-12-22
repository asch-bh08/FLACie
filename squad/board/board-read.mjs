// Prints the open list as JSON: {groups:[{name, items:[{id,name,when,started}]}], open, done, goal:{open, done} (only the Opus 5.6 asks), recent:[{id,name,where,by}]} (recent = last finished first). Reads files only.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO } from './lib.mjs';
import { count, readTask } from './task.mjs';
import { readPicks } from './pick.mjs';

// The percentage counts only the asks of the Opus 5.6 goal: 3o9 (21 Dec, 19:00) and later. Ids go up in order, so a plain comparison does.
// Decisions, answered questions, rules and doubles are not work: they count neither as done nor as open.
const FIRST = '3o9', GUIDES = new Set('3p0 3p6 3p9 3q0 3q4 3r0 3s3 3s8 3s9 3u4 3v5 3v6 3v9 3w1 3w3 3w5 3w7 3w9 3x5 3y1'.split(' '));
const TALK = /\[DONE: (?:by [\w-]{1,20}, )?(?:joined into|decision|question|answered|replaced by|in CLAUDE\.md)/i;
// the Hub, the accounts and the PCs: counted, but apart from the app
const SETUP = new Set('3p5 3p7 3p8 3q1 3q2 3q5 3q6 3q7 3s2 3u1 3v7 3w0 3w2 3x0 3x1 3x2 3x3 3x4 3x6 3x7 3x8 3x9 3y0 3y2 3y3 3y4 3y5 3y6 3y7 3y9 3z1 3z2 3z3 3z4 3z6 3z9 4a0 4a8 4a9 4b0 4b2 4b3 4b4 4b5 4b6 4b7 4b8 4b9 4c0 4c1 4c2'.split(' '));
export const goalOf = (open, closed) => {
  const mine = (id) => id && id.length === FIRST.length && id >= FIRST && !GUIDES.has(id), id = (l) => /^- \[x\] \*\*([0-9a-z]+)\*\*/.exec(l)?.[1];
  const o = open.filter(mine), d = closed.filter((l) => mine(id(l)) && !TALK.test(l)).map(id), app = (x) => !SETUP.has(x);
  return { open: o.length, done: d.length, app: { open: o.filter(app).length, done: d.filter(app).length } };
};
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
  for (const i of groups.flatMap((g) => g.items)) { const t = readTask(i.id, repo); if (t) i.parts = count(t); }
  const closed = lines(docs('QUEUE-DONE.md')).filter((l) => /^- \[x\]/.test(l));
  const recent = closed.slice(0, 20).map((l) => {
    const id = /^- \[x\] \*\*([0-9a-z]+)\*\*/.exec(l)?.[1], d = /\[DONE: (?:by ([\w-]{1,20}), )?([^\]]*)\]/.exec(l);
    return id && { id, name: l.split('So:').at(-1).replace(/\[DONE:[^\]]*\]/, '').trim().slice(0, 200), where: d?.[2].slice(0, 200) ?? null, by: d?.[1] ?? null };
  }).filter(Boolean);
  return { groups, open: open.length, done: closed.length, goal: goalOf(open.map((m) => m[2]), closed), recent, picks: readPicks(repo) };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(JSON.stringify(readBoard()));
