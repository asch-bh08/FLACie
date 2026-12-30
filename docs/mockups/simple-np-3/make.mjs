// Simple Now Playing on a wide window (4y4): columns side by side, each scrolling by itself; five ways. node docs/mockups/simple-np-3/make.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { make } from '../frame/make.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), set = JSON.parse(fs.readFileSync(path.join(here, '../../../design/icons.json'), 'utf8')), src = fs.readFileSync(path.join(here, 'app.src.js'), 'utf8');
const names = ['chevron-down', 'heart', 'heart-fill', 'more', 'shuffle', 'repeat', 'prev', 'next', 'play', 'pause', 'queue', 'lyrics', 'wave', 'info', 'volume-2', 'eq', 'gauge', 'moon', 'devices', 'jam', 'car', 'settings', 'retro', 'dj', 'mic', 'plus', 'albums', 'artists', 'share', 'download', 'radio', 'swap', 'x', 'chevron-up'];
fs.writeFileSync(path.join(here, 'app.js'), 'const IC=' + JSON.stringify(Object.fromEntries(names.map((n) => [n, (set.icons || set)[n].svg]))) + ';\n' + src);
const s = { '.fx .tags': 'New here: quality, 10 s, volume' };
make(import.meta.url, 'Simple in columns', {
  a: ['Song, Up next, everything', { '.r .sc .card': 'Lyrics first, all options below', '.au': 'The radio button, in words', ...s }],
  b: ['Third column has tabs', { '.r .tabs4': 'One thing at a time, no scrolling', '.ends': 'Radio button is now this switch', ...s }],
  c: ['The song in the middle', { '.q .qhead': 'Up next left', '.w .qhead': 'Lyrics right, large', '.chips': 'The rest opens from here' }],
  d: ['Two halves', { '.half .q .qhead': 'Up next above', '.half .w .qhead': 'Lyrics under it', '.chips': 'The rest opens from here' }],
  e: ['The song on top, three bands', { '.top1 .fx .tags': 'Player across the top', '.r .sc': 'All options, always open', '.w .qhead': 'Lyrics in the middle' }],
});
