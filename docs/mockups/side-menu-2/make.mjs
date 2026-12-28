// The side menu, second round (4w2): one order for web and phone, Settings with its own kind and still close on a phone; five ways. node docs/mockups/side-menu-2/make.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { make } from '../frame/make.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), set = JSON.parse(fs.readFileSync(path.join(here, '../../../design/icons.json'), 'utf8')), src = fs.readFileSync(path.join(here, 'app.src.js'), 'utf8');
const names = ['home', 'search', 'playlists', 'devices', 'settings', 'radio', 'jam', 'import', 'car', 'headphones', 'shield', 'more'];
fs.writeFileSync(path.join(here, 'app.js'), 'const IC=' + JSON.stringify(Object.fromEntries(names.map((n) => [n, (set.icons || set)[n].svg]))) + ';\n' + src);
make(import.meta.url, 'Side menu', {
  a: ['A gear by your name', { '.gear': 'Settings in one tap', '.pc .rail .cap2': 'Three kinds, one order' }],
  b: ['A card for each kind', { '.rail .card': 'Each kind in its own card', '.sheet .card': 'Each kind in its own card' }],
  c: ['More is a page', { '.page [data-g=jam]|.rail [data-g=jam]': 'Each line says what it does' }],
  d: ['A fan at your thumb', { '.fan [data-g=set]': 'Settings is nearest the thumb', '.pc .rail .kind': 'A colour for each kind' }],
  e: ['The bar turns over', { '.tabs [data-g=set]': 'Press More twice for Settings', '.pc .rail .foot': 'The rest is a row of icons' }],
});
