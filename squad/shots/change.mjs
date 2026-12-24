// A picture of a change for the owner's report:  node squad/shots/change.mjs <board id> <web|phone> <name> <before|after> <picture.jpg>
// Same item, kind and name for the before and the after. The Hub shows them side by side.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ID, Refused, cli, gitIn } from '../board/lib.mjs';

/** When it was taken and of which version, as a comment inside the JPEG, so the Hub can say it (4h0). A before is of the code as it was when it was taken. */
export function stamped(b, stamp) {
  const at = b[2] === 0xff && b[3] === 0xe0 ? 4 + b.readUInt16BE(4) : 2, t = Buffer.from(`flacie:${JSON.stringify(stamp)}`), h = Buffer.from([0xff, 0xfe, 0, 0]); h.writeUInt16BE(t.length + 2, 2);
  return Buffer.concat([b.subarray(0, at), h, t, b.subarray(at)]);
}
function versionAt(kind, side, taken) {
  const git = gitIn(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..')), c = git(side === 'before' ? ['rev-list', '-1', `--before=${Math.floor(taken / 1000)}`, 'HEAD'] : ['rev-parse', 'HEAD'], { must: false }).out.trim(); if (!c) return null;
  const beta = kind === 'phone' && /versionName\s*=\s*"[^"]*?(b[\d.]+)"/.exec(git(['show', `${c}:android/app/build.gradle.kts`], { must: false }).out)?.[1]; return beta ? `${beta} (${c.slice(0, 9)})` : c.slice(0, 9);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await cli(async () => {
  const [item, kind, name, side, file] = process.argv.slice(2), shots = process.env.SQUAD_SHOT_DIR;
  if (!ID.test(item ?? '') || !['web', 'phone'].includes(kind) || !/^[a-z0-9-]{1,40}$/.test(name ?? '') || !['before', 'after'].includes(side)) throw new Refused('use: change.mjs <board id> <web|phone> <name-with-dashes> <before|after> <picture.jpg>');
  if (!shots) throw new Refused('no runner here to send it');
  const b = fs.readFileSync(file); if (b.length > 1e6 || b[0] !== 0xff || b[1] !== 0xd8) throw new Refused('a .jpg under 1 MB, please');
  const d = path.join(shots, '..', 'changes'), f = path.join(d, `${item}.${kind}.${name}.${side}.jpg`); fs.mkdirSync(d, { recursive: true }); const taken = Math.round(fs.statSync(file).mtimeMs), v = versionAt(kind, side, taken); fs.writeFileSync(`${f}.part`, stamped(b, { at: taken, ...(v && { v }) })); fs.renameSync(`${f}.part`, f);
  console.log(`saved: ${item} ${kind} ${name} ${side}`); return 0;
});
