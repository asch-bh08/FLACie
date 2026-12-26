// A sit rep for the Hub's own page (4l6):  node squad/shots/sitrep.mjs <board id> <facts.json> [folder with pictures]
// The facts: { title, about, shot, big, numbers, features, looks, repaired, left }, see squad/hub/lib/sitrep.mjs. Tomorrow's is a new file, no new code.
// The pictures: <web|phone>-<name>-<before|after>.jpg, only those the facts name. Facts and pictures stay on the Hub: never put them in the repo.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ID, Refused, cli } from '../board/lib.mjs';
import { clean, factsOf } from '../hub/lib/sitrep.mjs';

/** The facts as the comment of an empty JPEG: they go to the Hub the way pictures do. */
export function packed(facts) {
  const t = Buffer.from(`sitrep:${JSON.stringify(facts)}`); if (t.length > 65000) throw new Refused(`the facts are too long: ${t.length} bytes, 65000 at most`);
  const h = Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, 0]); h.writeUInt16BE(t.length + 2, 4); return Buffer.concat([h, t, Buffer.from([0xff, 0xd9])]);
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await cli(async () => {
  const [item, file, dir] = process.argv.slice(2), shots = process.env.SQUAD_SHOT_DIR; if (!ID.test(item ?? '') || !file) throw new Refused('use: sitrep.mjs <board id> <facts.json> [folder with pictures]'); if (!shots) throw new Refused('no runner here to send it');
  const facts = clean(JSON.parse(fs.readFileSync(file, 'utf8'))); if (!facts) throw new Refused('the facts have no title');
  const img = packed(facts); if (JSON.stringify(factsOf(img)) !== JSON.stringify(facts)) throw new Refused('the facts do not read back the same');
  const out = path.join(shots, '..', 'changes'), put = (name, b) => { const f = path.join(out, name); fs.writeFileSync(`${f}.part`, b); fs.renameSync(`${f}.part`, f); }; fs.mkdirSync(out, { recursive: true });
  let n = 0; const none = []; for (const p of ['big', 'features', 'looks', 'repaired', 'left'].flatMap((k) => facts[k].flatMap((x) => x.pics))) for (const side of ['before', 'after']) {
    const f = path.join(dir ?? '.', `${p.kind}-${p.name}-${side}.jpg`); if (!dir || !fs.existsSync(f)) { if (side === 'after') none.push(`${p.kind}-${p.name}`); continue; }
    const b = fs.readFileSync(f); if (b.length > 1e6 || b[0] !== 0xff || b[1] !== 0xd8) throw new Refused(`${f}: a .jpg under 1 MB, please`); put(`${item}.${p.kind}.sitrep-${p.name}.${side}.jpg`, b); n++;
  }
  put(`${item}.web.sitrep-facts.after.jpg`, img); console.log(`on its way to the Hub: the facts and ${n} pictures${none.length ? `. No picture for ${none.join(', ')}` : ''}`); return 0;
});
