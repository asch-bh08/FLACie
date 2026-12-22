// An account ticks an item off: node squad/board/done.mjs <id> "<commit, live or beta>"
// On the PC with the main checkout it is done at once; anywhere else the runner asks that PC through the hub. The Hub shows it within seconds.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { finish, gaps, readTask } from './task.mjs';
import { HERE, ID, Refused, clean, cli, sleep } from './lib.mjs';

await cli(async () => {
  const id = process.argv[2], where = clean(process.argv.slice(3).join(' '), 200), by = process.env.SQUAD_ACCOUNT || null, main = process.env.SQUAD_MAIN;
  if (!ID.test(id || '')) throw new Refused('use: done.mjs <id> "<commit, live or beta>"');
  const t = readTask(id); // every part on web and phone, each with its proof (3y9)
  if (!t) throw new Refused(`${id} has no checklist: node squad/board/task.mjs start ${id} "<each part asked for>" ..., then tick each part on web and phone with its proof`);
  const left = gaps(t); if (left.length) throw new Refused(`NOT DONE, ${left.length} open:\n${left.join('\n')}\nFinish them, or tick with "none: <why>" where one really is not needed.`);
  if (main) {
    const r = spawnSync(process.execPath, [path.join(main, 'squad/board/board-op.mjs')], { input: JSON.stringify({ op: 'done', id, where, by }), encoding: 'utf8', windowsHide: true, env: { ...process.env, SQUAD_REPO: main } });
    const o = JSON.parse(r.stdout || '{}'); if (!o.ok) throw new Refused(o.error || r.stderr.slice(-300) || 'failed'); finish(id); console.log(`DONE ${id} (commit docs/tasks/${id}.json)`); return 0;
  }
  if (!process.env.SQUAD_SHOT_DIR) throw new Refused('no main checkout here and no runner to ask');
  const dir = path.join(process.env.SQUAD_SHOT_DIR, '..', 'requests'), f = path.join(dir, `${Date.now()}-done`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ type: 'done', item: id, where })); fs.renameSync(f, `${f}.json`);
  finish(id);
  for (let i = 0; i < 30 && fs.existsSync(`${f}.json`); i++) await sleep(1000);
  console.log(fs.existsSync(`${f}.json`) ? `${id}: waiting for the hub, it will go by itself` : `${id}: sent to the hub`); return 0;
});
