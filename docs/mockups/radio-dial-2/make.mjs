// Radio, round two (4l9, 4w1): On air instead of a seek bar, a tuner's details, the station's logo first, six keys, station up and down. Five looks, both places, PC and phone. Invented stations, no sound.
// node docs/mockups/radio-dial-2/make.mjs   (writes a.html to e.html from app.css, app.js and ../library/art.js)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8'), faces = read('../status/a.html').match(/@font-face\{[^}]+\}/g).join('');
const N = {
  a: ['Shelf radio', { '.unit .big': 'Name in light dots', '.unit .pre': 'Six keys under the display' }],
  b: ['Six big keys', { '.big6': 'Your six stations, big', '.car .hero': 'Logo in front of the song' }],
  c: ['A roll for each region', { '.rl .chips': 'By region or family', '.drum': 'Roll through its stations' }],
  d: ['Station poster', { '.pos .h .lg': 'The logo is the picture', '.pos .shw': 'The show and what is next' }],
  e: ['Programme guide', { '.gd': 'What is on now and next, everywhere' }],
};
for (const [k, [n, diffs]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Radio ${k.toUpperCase()}: ${n}</title><style>${faces}\n${read('app.css')}</style></head><body><div id="tools"><button class="on" data-act="radio">Radio</button><button data-act="np">Up next</button><i></i><button class="on" data-act="pc">PC</button><button data-act="phone">Phone</button><button class="on" data-act="labels">Labels</button></div><div id="app"></div><script>window.V='${k}';window.DIFFS=${JSON.stringify({ ...diffs, '.inf': 'Press for the details' })};\n${read('../library/art.js')}\n{${read('app.js')}}</script></body></html>`);
execFileSync(process.execPath, [path.join(out, '../../../squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log('5 made');
