// Home with Radio in the half circle (4v0): five ways to use the whole window, on a PC and on a phone. Invented stations, no sound.
// node docs/mockups/radio-home/make.mjs   (writes a.html to e.html from app.css, app.js and ../library/art.js)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8'), faces = read('../status/a.html').match(/@font-face\{[^}]+\}/g).join('');
const N = {
  a: ['Three parts, grown', { '.stage': 'Fills its column', '.picks .card .cv': 'Bigger covers', '.st .rows': 'List without gaps' }],
  b: ['One wide arc', { '.stage': 'Edge to edge', '.foot': 'Stations under it' }],
  c: ['Big cover, dial beside it', { '.big': 'Cover as big as it goes', '.its': 'Dial on its side', '.picks .grid': 'Picks fill the rest' }],
  d: ['Half dial, half stations', { '.stage': 'Dial takes half', '.st .grid': 'Stations as covers' }],
  e: ['Fan of covers', { '.stage': 'Covers in a fan', '.st .hs': 'All stations in a row' }],
};
for (const [k, [n, diffs]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Home with Radio ${k.toUpperCase()}: ${n}</title><style>${faces}\n${read('app.css')}</style></head><body><div id="tools"><button class="on" data-act="pc">PC</button><button data-act="phone">Phone</button><button class="on" data-act="labels">Labels</button></div><div id="app"></div><script>window.V='${k}';window.DIFFS=${JSON.stringify(diffs)};\n${read('../library/art.js')}\n${read('app.js')}</script></body></html>`);
execFileSync(process.execPath, [path.join(out, '../../../squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log('5 made');
