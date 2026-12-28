// One DAB dial for the Radio page and for Now Playing's Up next (4l9, 4m5, 4s2, 4v4, 4v6): five looks, both places, PC and phone. Invented stations, no sound.
// node docs/mockups/radio-dial/make.mjs   (writes a.html to e.html from app.css, app.js and ../library/art.js)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8'), faces = read('../status/a.html').match(/@font-face\{[^}]+\}/g).join('');
const N = {
  a: ['Light dots', { '.lcd canvas': 'Name in light dots', '.lcd .l3': 'What is on there', '.keys': 'Arrows or drag' }],
  b: ['Roll of names', { '.drum': 'Names roll up and down' }],
  c: ['Covers', { '.flow': 'Swipe through covers' }],
  d: ['Round knob', { '.knob': 'Turn it round', '.scr': 'Display in the middle' }],
  e: ['A display each', { '.wall': 'All stations at once' }],
};
for (const [k, [n, diffs]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Radio dial ${k.toUpperCase()}: ${n}</title><style>${faces}\n${read('app.css')}</style></head><body><div id="tools"><button class="on" data-act="radio">Radio</button><button data-act="np">Up next</button><i></i><button class="on" data-act="pc">PC</button><button data-act="phone">Phone</button><button class="on" data-act="labels">Labels</button></div><div id="app"></div><script>window.V='${k}';window.DIFFS=${JSON.stringify({ ...diffs, '.state': 'Changes only with Listen' })};\n${read('../library/art.js')}\n{${read('app.js')}}</script></body></html>`);
execFileSync(process.execPath, [path.join(out, '../../../squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log('5 made');
