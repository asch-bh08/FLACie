// Simple Now Playing on a phone (5b3): ten ways to use the space, and ten places for the way to the full view. node docs/mockups/simple-np-4/make.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { make } from '../frame/make.mjs';
const here = path.dirname(fileURLToPath(import.meta.url)), set = JSON.parse(fs.readFileSync(path.join(here, '../../../design/icons.json'), 'utf8')), src = fs.readFileSync(path.join(here, 'app.src.js'), 'utf8'), icons = set.icons || set;
const names = ['chevron-down', 'chevron-up', 'heart', 'heart-fill', 'more', 'shuffle', 'repeat', 'prev', 'next', 'play', 'pause', 'queue', 'lyrics', 'wave', 'info', 'volume-1', 'volume-2', 'eq', 'gauge', 'moon', 'devices', 'jam', 'car', 'settings', 'retro', 'dj', 'mic', 'plus', 'albums', 'artists', 'share', 'download', 'radio', 'swap', 'x', 'expand', 'check', 'note'];
fs.writeFileSync(path.join(here, 'app.js'), 'const IC=' + JSON.stringify(Object.fromEntries(names.map((n) => [n, icons[n].svg]))) + ';\n' + src);
make(import.meta.url, 'Simple on a phone', {
  a: ['Small cover, one list', { '.small': 'Small cover, more songs', '.qhead': 'Up next starts higher', '.lines': 'One line per option' }],
  b: ['Everything fits, four buttons', { '.room .cv': 'Large cover, no scrolling', '.nav5': 'The rest opens from here' }],
  c: ['Tabs under the player', { '.nav5': 'One part at a time', '.fv': 'Full view: an icon', '.small': 'Player always in sight' }],
  d: ['Player at your thumb', { '.dock': 'Player at the bottom', '.fullb': 'Full view: top left', '.qhead': 'Songs above it' }],
  e: ['The cover turns', { '.stage': 'Cover, lyrics or graphs here', '.sw2 .f': 'Full view: in this row', '.under': 'Four options, one row' }],
  f: ['Swipe between three pages', { '.names': 'Swipe sideways, or tap', '.room .cv': 'Song fits on one page' }],
  g: ['A board of tiles', { '.board': 'Each tile shows its setting', '.fvt': 'Full view: the last tile', '.small': 'Small cover' }],
  h: ['Cover to the edges', { '.hero .nm': 'Name on the cover', '.fullb': 'Full view: on the cover', '.qhead': 'One scroll, player stays' }],
  i: ['Only the essentials', { '.ct': 'Three very large buttons', '.nextl': 'Next song, tap for all', '.allb': 'Everything else, one list' }],
  j: ['Pull Up next up', { '.peek .grip': 'Pull up for all songs', '.nav5': 'Options and Full view' }],
});
