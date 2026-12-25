// Closes several asks that are not work on the app, each with its proof, through task.mjs and done.mjs:  node squad/board/close-many.mjs <file.json>
// [{id, parts:[[name, web proof, phone proof or nothing]], where}]. An ask that has a checklist already is left alone.
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const L = path.resolve(import.meta.dirname, '..', '..'); const run = (...a) => { const r = spawnSync('node', a, { cwd: L, encoding: 'utf8', env: { ...process.env, SQUAD_WORKTREE: L } }); return { ok: r.status === 0, t: (r.stdout + r.stderr).trim().split('\n').pop() }; };
const T = 'squad/board/task.mjs';
for (const x of JSON.parse(fs.readFileSync(process.argv[2]))) {
  if (fs.existsSync(`${L}/docs/tasks/${x.id}.json`)) { console.log(x.id, 'HAS A CHECKLIST, left'); continue; }
  const say = x.none ?? 'none: about how the squad works, no page of the app changes'; let r = run(T, 'start', x.id, '--small', ...x.parts.map((p) => p[0])); if (!r.ok) { console.log(x.id, r.t); continue; }
  const all = [...x.parts, ['', say, say], ['', say, say]]; let bad = '';
  all.forEach((p, i) => { for (const [s, v] of [['web', p[1]], ['phone', p[2] ?? say]]) { r = run(T, 'tick', x.id, String(i + 1), s, v); if (!r.ok) bad ||= r.t; } });
  console.log(x.id, bad || run('squad/board/done.mjs', x.id, x.where).t);
}
