// The side menu (4w2): Settings with the rest of More, in a better order; five ways, PC and phone. node docs/mockups/side-menu/make.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { make } from '../frame/make.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), set = JSON.parse(fs.readFileSync(path.join(here, '../../../design/icons.json'), 'utf8')), src = fs.readFileSync(path.join(here, 'app.src.js'), 'utf8');
const names = ['home', 'search', 'playlists', 'devices', 'settings', 'radio', 'jam', 'import', 'car', 'headphones', 'shield', 'more'];
fs.writeFileSync(path.join(here, 'app.js'), 'const IC=' + JSON.stringify(Object.fromEntries(names.map((n) => [n, (set.icons || set)[n].svg]))) + ';\n' + src);
make(import.meta.url, 'Side menu', {
  a: ['Settings in More', { '[data-g=set]': 'Settings is in More now', '.pc [data-g=radio]': 'Radio moves up' }],
  b: ['By what you do', { '.pc .cap2': 'Groups with a name', '.sheet .cap2': 'The same groups', '[data-g=set]': 'Settings is with the tools' }],
  c: ['Settings at the foot', { '[data-g=set]': 'Settings always at the bottom' }],
  d: ['More folds', { '.pc [data-more]': 'Press: More opens and closes', '[data-g=set]': 'Settings is inside' }],
  e: ['More as tiles', { '.tiles': 'More as small tiles', '[data-g=set]': 'Settings is a tile' }],
});
