// Talking to the DJ in the player bar (4v2): your words live, then the DJ's, between Repeat and the DJ button. Made-up songs, no sound. The app's frame comes from ../radio-dial/app.css.
// node docs/mockups/dj-words/make.mjs   (writes a.html to e.html from app.css, app.js and ../library/art.js)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8'), faces = read('../status/a.html').match(/@font-face\{[^}]+\}/g).join('');
const N = {
  a: ['Like Up next', { '.wd': 'Same style as Up next' }],
  b: ['You and the DJ', { '.wd': 'Both on two lines' }],
  c: ['The DJ button opens', { '.pill.wd': 'The button grows' }],
  d: ['Word by word', { '.kara': 'Big words, no box' }],
  e: ['Talk above the bar', { '.talkb': 'Whole talk above' }],
};
for (const [k, [n, diffs]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Talking to the DJ ${k.toUpperCase()}: ${n}</title><style>${faces}\n${read('../radio-dial/app.css')}\n${read('app.css')}</style></head><body><div id="tools"><button class="on" data-act="pc">PC</button><button data-act="phone">Phone</button><button class="on" data-act="labels">Labels</button></div><div id="app"></div><script>window.V='${k}';window.DIFFS=${JSON.stringify(diffs)};\n${read('../library/art.js')}\n{${read('app.js')}}</script></body></html>`);
execFileSync(process.execPath, [path.join(out, '../../../squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log('5 made');
