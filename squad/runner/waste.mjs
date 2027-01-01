// Where a day's time and usage went in the chats of this PC (22 Dec, 4b9). Costs no usage: it only reads the runner's own logs.
//   node squad/runner/waste.mjs [--hours 24] [--state <folder>]
// Three short lists: what was waited for longest, what put the most text into the chats (text read = usage), what failed again and again.
// The commands stay on this PC: never copy this report to GitHub.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';

/** One name for commands that are the same job: the script or program, without paths, numbers and names of one time. */
export function job(tool, input = {}) {
  if (!['Bash', 'PowerShell'].includes(tool)) return tool;
  const c = String(input.command ?? '').replace(/^\s*(?:cd|Set-Location)\s+\S+\s*(?:&&|;|\n)\s*/i, '');
  const s = /([\w.-]+\.(?:spec\.ts|test\.mjs|mjs|ps1|py|sh))\b/.exec(c)?.[1]; if (s) return s;
  const p = /(?:^|[;&|\n(]\s*)(gradlew(?:\.bat)?|dotnet \w+|npx playwright|npm \w+|gh \w+ \w+|git \w+|adb|ssh|scp|curl|sleep|grep|sed|cat|python|node)\b/.exec(c)?.[1];
  return p ?? (c.trim().split(/\s+/)[0] || tool).slice(0, 40);
}
/** The log's lines, summed per job. A call lasts from the line that asks to the line that answers. Calls sent side by side are answered together, when the slowest is done, so they share that
 *  one wait: counted whole for each, a file read beside a test looked as slow as the test (1 Jan). */
export function sum(events, from = 0) {
  const open = new Map(), by = new Map(), beside = new Map(); let read = 0;
  for (const e of events) for (const c of Array.isArray(e.message?.content) ? e.message.content : []) if (c.type === 'tool_use') { const m = e.message.id ?? c.id; beside.set(m, (beside.get(m) ?? new Set()).add(c.id)); }
  for (const e of events) {
    const at = Date.parse(e.timestamp ?? '') || null; if (at && at < from) continue;
    for (const c of Array.isArray(e.message?.content) ? e.message.content : []) {
      if (c.type === 'tool_use') open.set(c.id, { name: job(c.name, c.input), at, share: beside.get(e.message.id ?? c.id).size });
      if (c.type === 'tool_result' && open.has(c.tool_use_id)) {
        const o = open.get(c.tool_use_id); open.delete(c.tool_use_id);
        const r = by.get(o.name) ?? { name: o.name, times: 0, minutes: 0, tokens: 0, failed: 0 }; by.set(o.name, r);
        const size = typeof c.content === 'string' ? c.content.length : (c.content ?? []).reduce((n, x) => n + (x.type === 'text' ? x.text.length : 6000), 0);   // a picture reads as about 1,500 tokens
        r.times++; r.tokens += size / 4; read += size / 4; if (c.is_error) r.failed++; if (o.at && at) r.minutes += (at - o.at) / 60000 / o.share;
      }
    }
  }
  return { jobs: [...by.values()], read };
}
export function report(jobs, read) {
  const top = (k, f, min) => jobs.filter((j) => j[k] > min).sort((a, b) => b[k] - a[k]).slice(0, 8).map((j) => `  ${f(j)}  ${j.name}`).join('\n') || '  nothing worth a tool';
  return `Waited for longest\n${top('minutes', (j) => `${Math.round(j.minutes)} min in ${j.times}`, 5)}\nMost text read (about ${Math.round(read / 1000)}k tokens in all)\n${top('tokens', (j) => `${Math.round(j.tokens / 1000)}k in ${j.times}`, 5000)}\nFailed most\n${top('failed', (j) => `${j.failed} of ${j.times}`, 2)}`;
}
/** The end of a big log: a day never needs more. */
export function tail(file, most = 120 << 20) {
  const n = fs.statSync(file).size, from = Math.max(0, n - most), b = Buffer.alloc(n - from), fd = fs.openSync(file, 'r'); try { fs.readSync(fd, b, 0, b.length, from); } finally { fs.closeSync(fd); }
  return b.toString('utf8').split('\n').slice(from ? 1 : 0).flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; }, hours = Number(arg('hours', 24)) || 24;
  const state = arg('state', process.env.SQUAD_SHOT_DIR ? path.join(process.env.SQUAD_SHOT_DIR, '..', '..') : process.platform === 'win32' ? 'C:/FLACie-handoff/squad/state' : path.join(process.env.HOME, 'squad', 'state'));
  const all = fs.readdirSync(state).map((d) => path.join(state, d, 'log.jsonl')).filter((f) => fs.existsSync(f)).map((f) => sum(tail(f), Date.now() - hours * 36e5));
  const by = new Map(); for (const j of all.flatMap((a) => a.jobs)) { const r = by.get(j.name); if (r) for (const k of ['times', 'minutes', 'tokens', 'failed']) r[k] += j[k]; else by.set(j.name, { ...j }); }
  console.log(`The last ${hours} hours, ${all.length} chats on this PC\n${report([...by.values()], all.reduce((n, a) => n + a.read, 0))}`);
}
