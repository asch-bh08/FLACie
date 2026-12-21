// An account ticks an item off: node squad/board/done.mjs <id> "<commit, live or beta>"
// On the PC with the main checkout it is done at once; anywhere else the runner asks that PC through the hub. The Hub shows it within seconds.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { HERE, ID, Refused, clean, cli, sleep } from './lib.mjs';

await cli(async () => {
  const id = process.argv[2], where = clean(process.argv.slice(3).join(' '), 200), by = process.env.SQUAD_ACCOUNT || null, main = process.env.SQUAD_MAIN;
  if (!ID.test(id || '')) throw new Refused('use: done.mjs <id> "<commit, live or beta>"');
  if (main) {
    const r = spawnSync(process.execPath, [path.join(main, 'squad/board/board-op.mjs')], { input: JSON.stringify({ op: 'done', id, where, by }), encoding: 'utf8', windowsHide: true, env: { ...process.env, SQUAD_REPO: main } });
    const o = JSON.parse(r.stdout || '{}'); if (!o.ok) throw new Refused(o.error || r.stderr.slice(-300) || 'failed'); console.log(`DONE ${id}`); return 0;
  }
  if (!process.env.SQUAD_SHOT_DIR) throw new Refused('no main checkout here and no runner to ask');
  const dir = path.join(process.env.SQUAD_SHOT_DIR, '..', 'requests'), f = path.join(dir, `${Date.now()}-done`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, JSON.stringify({ type: 'done', item: id, where })); fs.renameSync(f, `${f}.json`);
  for (let i = 0; i < 30 && fs.existsSync(`${f}.json`); i++) await sleep(1000);
  console.log(fs.existsSync(`${f}.json`) ? `${id}: waiting for the hub, it will go by itself` : `${id}: sent to the hub`); return 0;
});
