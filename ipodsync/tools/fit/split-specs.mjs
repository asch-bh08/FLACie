// split-specs.mjs: which browser specs one of GitHub's machines runs, so that all machines are done at about the same time (22 Dec, 4b9).
//   node ipodsync/tools/fit/split-specs.mjs 3/10 [spec ...]     the specs of machine 3 of 10 (no spec named: all of them)
//   node ipodsync/tools/fit/split-specs.mjs --learn <run id>    read how long each spec took in a finished full run into spec-times.json
// Playwright's own --shard counts tests, not minutes: one machine ran 32 minutes while the others were done after 5 to 20. A spec nobody has timed yet
// counts as half a minute. Every spec is on exactly one machine (test/split.test.mjs).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), dir = path.join(here, '..', '..', 'tests', 'web-smoke'), TIMES = path.join(here, 'spec-times.json');
export const all = () => fs.readdirSync(dir).filter((f) => f.endsWith('.spec.ts')).sort();
/** The longest first, each to the machine with the least to do. A machine runs [lanes] files side by side, so no machine is quicker than its longest file. */
export function split(specs, machines, times, unknown = 30) {
  const parts = Array.from({ length: machines }, () => ({ secs: 0, specs: [] })), cost = (s) => times[s] ?? unknown;
  for (const s of [...new Set(specs)].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))) { const p = parts.reduce((x, y) => (y.secs < x.secs ? y : x)); p.specs.push(s); p.secs += cost(s); }
  for (const p of parts) p.specs.sort();
  return parts;
}
/** Seconds per spec from the lines of Playwright's list reporter: "✓  12 a.spec.ts:3:1 › name (4.5s)". */
export function learn(text, into = {}) {
  for (const l of text.replace(/\u001b\[[0-9;]*m/g, '').split('\n')) {
    const m = /\s\d+ .*?([\w.-]+\.spec\.ts)\b.* › .*\((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/.exec(l);   // (its place, or its name in the title for tests a helper file writes)
    if (m) into[m[1]] = (into[m[1]] ?? 0) + Number(m[2]) * { ms: .001, s: 1, m: 60 }[m[3]];
  }
  return into;
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [first, ...rest] = process.argv.slice(2);
  if (first === '--learn') {
    const api = (p, ...a) => { const r = spawnSync('gh', ['api', ...a, p], { encoding: 'utf8', maxBuffer: 256 << 20, windowsHide: true }); if (r.status !== 0) throw new Error(r.stderr.slice(0, 300)); return r.stdout; };
    const repo = 'repos/asch-bh08/FLACie/actions', got = {}, id = Number(rest[0]); if (!id) throw new Error('which run?');
    for (const j of JSON.parse(api(`${repo}/runs/${id}/jobs?per_page=50`)).jobs.filter((x) => /browser/.test(x.name))) learn(api(`${repo}/jobs/${j.id}/logs`, '--allow-escape-sequences'), got);
    const old = fs.existsSync(TIMES) ? JSON.parse(fs.readFileSync(TIMES, 'utf8')) : {}, have = new Set(all());
    const next = Object.fromEntries(Object.entries({ ...old, ...got }).filter(([s]) => have.has(s)).sort(([a], [b]) => (a < b ? -1 : 1)).map(([s, v]) => [s, Math.max(1, Math.round(v))]));
    fs.writeFileSync(TIMES, JSON.stringify(next, null, 1) + '\n'); console.log(`${Object.keys(got).length} specs timed, ${Object.keys(next).length} known`);
  } else {
    const m = /^(\d+)\/(\d+)$/.exec(first ?? ''); if (!m || +m[1] < 1 || +m[1] > +m[2]) throw new Error('use: split-specs.mjs <n>/<of> [spec ...]');
    console.log(split(rest.length ? rest : all(), +m[2], JSON.parse(fs.readFileSync(TIMES, 'utf8')))[+m[1] - 1].specs.join(' '));
  }
}
