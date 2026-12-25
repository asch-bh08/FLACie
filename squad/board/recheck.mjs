// Done asks looked at again (4k0): node squad/board/recheck.mjs <file.json>, a list of {id, fine:"<what proves it>"} or
// {id, reopen:"<what is left; the cause; what counts as proof>"}. The queue is public: your own words, never the owner's. Works on the PC with the main checkout.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Refused, cli } from './lib.mjs';

await cli(async () => {
  const f = process.argv[2], main = process.env.SQUAD_MAIN; if (!f) throw new Refused('use: recheck.mjs <file.json>'); if (!main) throw new Refused('only on the PC with the main checkout');
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'board-op.mjs')], { input: JSON.stringify({ op: 'recheck', items: JSON.parse(fs.readFileSync(f, 'utf8')) }), encoding: 'utf8', windowsHide: true, env: { ...process.env, SQUAD_REPO: main } });
  const o = JSON.parse(r.stdout || '{}'); if (!o.ok) throw new Refused(o.error || r.stderr.slice(-300) || 'failed');
  console.log(`${o.fine} fine, ${o.reopened} reopened${o.pushed ? '' : ' (not pushed yet)'}`);
});
