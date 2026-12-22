// A picture of a change for the owner's report:  node squad/shots/change.mjs <board id> <web|phone> <name> <before|after> <picture.jpg>
// Same item, kind and name for the before and the after. The Hub shows them side by side.
import fs from 'node:fs';
import path from 'node:path';
import { ID, Refused, cli } from '../board/lib.mjs';

await cli(async () => {
  const [item, kind, name, side, file] = process.argv.slice(2), shots = process.env.SQUAD_SHOT_DIR;
  if (!ID.test(item ?? '') || !['web', 'phone'].includes(kind) || !/^[a-z0-9-]{1,40}$/.test(name ?? '') || !['before', 'after'].includes(side)) throw new Refused('use: change.mjs <board id> <web|phone> <name-with-dashes> <before|after> <picture.jpg>');
  if (!shots) throw new Refused('no runner here to send it');
  const b = fs.readFileSync(file); if (b.length > 1e6 || b[0] !== 0xff || b[1] !== 0xd8) throw new Refused('a .jpg under 1 MB, please');
  const d = path.join(shots, '..', 'changes'), f = path.join(d, `${item}.${kind}.${name}.${side}.jpg`); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(`${f}.part`, b); fs.renameSync(`${f}.part`, f);
  console.log(`saved: ${item} ${kind} ${name} ${side}`); return 0;
});
