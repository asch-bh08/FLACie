// What small mockup sets share: fonts, the app's frame (../radio-dial/app.css), the made-up covers, icons and the PC / Phone / Labels buttons.
// Used by the make.mjs of a set: make(import.meta.url, 'Title', { a: ['Name', { '.css': 'Two or three words' }], ... }, '<extra buttons>')
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(f, 'utf8');
export function make(url, title, N, tools = '') {
  const out = path.dirname(fileURLToPath(url)), up = (f) => read(path.join(here, '..', f)), own = (f) => read(path.join(out, f)), faces = up('status/a.html').match(/@font-face\{[^}]+\}/g).join('');
  for (const [k, [n, diffs]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} ${k.toUpperCase()}: ${n}</title><style>${faces}\n${up('radio-dial/app.css')}\n${own('app.css')}</style></head><body><div id="tools">${tools}<button class="on" data-act="pc">PC</button><button data-act="phone">Phone</button><button class="on" data-act="labels">Labels</button></div><div id="app"></div><script>window.V='${k}';window.DIFFS=${JSON.stringify(diffs)};\n${up('library/art.js')}\n{${up('frame/frame.js')}\n${own('app.js')}}</script></body></html>`);
  execFileSync(process.execPath, [path.join(here, '../../../squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log(path.basename(out), 'made');
}
