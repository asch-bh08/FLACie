// Start, stop or prompt this PC's accounts without the Hub:  node squad/runner/squad.mjs status | start|stop|reset <id|all> | say <id|all> "<text>"
import fs from 'node:fs'; import path from 'node:path';
const cfg = JSON.parse(fs.readFileSync(process.env.SQUAD_RUNNER_CONFIG, 'utf8'));
const [cmd, who, ...rest] = process.argv.slice(2); const ids = cfg.accounts.map(a => a.id);
if (['start', 'stop', 'reset', 'say'].includes(cmd)) {
  const to = who === 'all' ? ids : [who]; if (!to.every(i => ids.includes(i))) { console.log(`accounts here: ${ids.join(', ')}`); process.exit(1); }
  if (cmd === 'say' && !rest.join(' ').trim()) { console.log('say what?'); process.exit(1); }
  for (const account of to) { const f = path.join(cfg.stateDir, 'inbox', `${Date.now()}-${account}`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ type: cmd === 'say' ? 'prompt' : cmd, account, text: rest.join(' ') || undefined })); fs.renameSync(f, `${f}.json`); console.log(`${cmd} sent to ${account}`); }
} else for (const id of ids) {
  let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(cfg.stateDir, id, 'status.json'), 'utf8')); } catch { /* not started yet */ }
  console.log(`${id} ${s.state ?? 'never started'} | item ${s.item ?? '-'} | ${s.task ?? '-'} | 5-hour ${s.usage?.fiveHour ?? '?'}% weekly ${s.usage?.weekly ?? '?'}% | last ${s.lastActivity ?? '-'}`);
}
