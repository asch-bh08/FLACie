// Simple Now Playing, second round (4u9): one page with every feature on it, the queue first after the buttons; five ways. node docs/mockups/simple-np-2/make.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { make } from '../frame/make.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), set = JSON.parse(fs.readFileSync(path.join(here, '../../../design/icons.json'), 'utf8')), src = fs.readFileSync(path.join(here, 'app.src.js'), 'utf8');
const names = ['chevron-down', 'heart', 'heart-fill', 'more', 'shuffle', 'repeat', 'prev', 'next', 'play', 'pause', 'queue', 'lyrics', 'wave', 'info', 'volume-2', 'eq', 'gauge', 'moon', 'devices', 'jam', 'car', 'settings', 'retro', 'dj', 'mic', 'plus', 'albums', 'artists', 'share', 'download', 'radio', 'swap', 'x', 'chevron-up'];
fs.writeFileSync(path.join(here, 'app.js'), 'const IC=' + JSON.stringify(Object.fromEntries(names.map((n) => [n, (set.icons || set)[n].svg]))) + ';\n' + src);
const s = { '.sw': 'Back to the full view' };
make(import.meta.url, 'Simple Now Playing', {
  a: ['One calm page, scroll for more', { '.va .qhead': 'Scroll on: every option below the queue', ...s }],
  b: ['Four tabs under the buttons', { '.tabs4': 'Up next, Lyrics, Sound, More', ...s }],
  c: ['The cover turns over', { '.turn': 'Tap: all options on the back', ...s }],
  d: ['Next to what it changes', { '.near': 'Sound and speakers sit by the buttons', ...s }],
  e: ['One strip of options', { '.chips': 'Swipe sideways for every option', '.qhead': 'Pull the queue up', ...s }],
});
