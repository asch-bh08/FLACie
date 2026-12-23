// Burn a CD (4e6): built from the Library's frame, covers and fonts plus v.js and style.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8').replace(/\r\n/g, '\n');
const N = {
  a: ['The disc fills up', 'A real disc on top: every slice is a song, and you see at once how full it is. The songs are the list under it.', { '.hA .dsc': 'The disc fills up' }],
  b: ['List first', 'The songs are the page. One slim bar with the time and the button stays on top while you scroll.', { '.bB': 'Time and button stay on top' }],
  c: ['The CD case', 'The case as it would lie in the car: a cover made from your albums, the song list on the back.', { '.case': 'A cover made for you', '.back': 'Songs on the back' }],
  d: ['Three steps', 'Which songs, how many discs, burn it. One step open at a time, its answer stays on the line.', { '.st:nth-of-type(1)': 'One step at a time' }],
};
let app = read('../library/app.js');
const swap = (a, b) => { if (!app.includes(a)) throw new Error(`not in app.js: ${a}`); app = app.split(a).join(b); };
swap('Your <i>library</i>', 'Burn a <i>CD</i>'); swap('${I.back}Library', '${I.back}Burn a CD');
const js = [read('../library/art.js'), app, read('v.js')].join('\n'), base = read('../library/a.html');
const fonts = /@font-face\{.*?(?=\n)/.exec(base)[0], tail = base.slice(base.indexOf('\ndocument.head.append(Object.assign'));
for (const [k, [n, , d]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Burn a CD ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('../library/style.css')}\n${read('style.css')}</style></head><body>
<div class="about"><div><b>${k.toUpperCase()}. ${n}</b></div><div class="seg dev"><button data-d="ph" class="on">Phone</button><button data-d="pc">PC</button></div><div class="seg"><button data-e="" class="on">With songs</button><button data-e="1">No favourites yet</button></div></div>
<div class="show"><div class="fr ph" id="phf"></div><div class="pcbox" id="pcb"><div class="fr pc" id="pcf"></div></div></div>
<script>window.DIFFS = ${JSON.stringify(Object.fromEntries(Object.entries(d).map(([s, w]) => [`#pcf ${s}|${s}`, w])))}; const K='${k}';\n${js}${tail}`);
fs.writeFileSync(path.join(out, '../../picks/burn-cd.json'), JSON.stringify({ id: 'burn-cd', item: '4e6', title: 'Burn a CD', question: 'Which page for burning a CD? All four do the same: favourites or a playlist, the years, one disc or two, leave a song out. Try 1 disc and 2 discs.',
  options: Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/burn-cd/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
