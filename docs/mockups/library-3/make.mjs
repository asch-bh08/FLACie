// The Library page, round three (4a3): today's page with covers in it, five ways. Uses ../library (art, made-up music, fonts) plus v3.js and style3.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8').replace(/\r\n/g, '\n');
const N = {
  k: ['A cover for each icon', 'The closest to today. Full covers: playlists, a bit bigger. Preview: a real cover where the icon was, in the top boxes and Browse. Text: everything that is not music.'],
  l: ['Big, small, words', 'Full covers: playlists, extra big. Preview: a row of small covers in each top box. Text: everything from Radio down loses its box, and Browse is large words.'],
  m: ['Boxes made of covers', 'Full covers: the top boxes are covers themselves, and playlists. Preview: three small covers at the end of each Browse box. Text: one quiet list for the rest.'],
  n: ['Words up top, covers below', 'Full covers: playlists, then a row of covers for artists, albums, songs and genres in Browse. Text: the top six are only names and numbers.'],
  o: ['One big, the rest small', 'Full covers: a large Liked songs box and a large first playlist. Preview: one cover in the other boxes, faces on Radio and Jams. Text: devices, sound and sources.'],
};
// What is different, as labels on the picture: squad/board/callouts.js draws them
const D = {
  k: { '.tp .duo3.x-mixes': 'Cover, not icon', '.mine': 'Bigger covers', '.t-made .gl': 'New icon', '.brw': 'Covers here too' },
  l: { '.tp .t-newsongs': 'Row of covers', '.mine': 'Extra big covers', '.t-made': 'Only words, new icon', '.brw': 'Large words' },
  m: { '.tp .t-newsongs': 'Box is a cover', '.mine': 'Bigger covers', '.t-made': 'Quiet list, new icon', '.brw': 'Three small covers' },
  n: { '.tp': 'Only words', '.mine': 'Bigger covers', '.t-made .gl': 'New icon', '.bsw': 'Rows of covers' },
  o: { '.lead3': 'Liked songs leads', '.mine .pc3': 'First one big', '.t-made': 'Faces, new icon', '.brw': 'Three small covers' },
};
const icons = JSON.parse(read('../../../design/icons.json')).icons, use = ['home', 'search', 'playlists', 'devices', 'settings', 'radio', 'jam', 'import', 'car', 'headphones', 'heart', 'heart-fill', 'plus', 'songs', 'play', 'pause', 'prev', 'next', 'shuffle', 'repeat', 'save-offline', 'retro', 'artists', 'albums', 'star', 'jellyfin', 'folder', 'download', 'chevron-right', 'lines', 'mic', 'wave', 'dj', 'more', 'volume-2', 'expand'];
const js = ['../library/art.js', '../library/app.js', 'v3.js'].map(read).join('\n'), fonts = /@font-face\{.*?(?=\n)/.exec(read('../library/a.html'))[0];
for (const [k, [n]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Library ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('../library/style.css')}\n${read('style3.css')}</style></head><body>
<div class="about" id="ab"><div><b>${k.toUpperCase()}. ${n}</b></div><div class="seg dev"><button data-d="both">Both</button><button data-d="ph">Phone</button><button data-d="pc">PC</button></div><div class="seg"><button data-e="" class="on">Full</button><button data-e="1">Empty</button></div></div>
<div class="show"><div class="fr ph" id="phf"></div><div class="pcbox" id="pcb"><div class="fr pc" id="pcf"></div></div></div>
<script>window.DIFFS = ${JSON.stringify(Object.fromEntries(Object.entries(D[k]).map(([s, w]) => [`#pcf ${s}|${s}`, w])))}; const K='${k}', X=${JSON.stringify(Object.fromEntries(use.map((u) => [u, icons[u]])))};\n${js}</script></body></html>`);
const pick = (id, title, question, options, recommend) => fs.writeFileSync(path.join(out, `../../picks/${id}.json`), JSON.stringify({ id, item: '4a3', title, question, options, ...(recommend ? { recommend } : {}) }, null, 1) + '\n');
const old = (f) => JSON.parse(read(`../../picks/${f}.json`)).options;
pick('library-3', 'The Library page: today’s page with covers', 'Five new ones, all today’s page with covers in it. Which one? The ten earlier ones are in the next pick; one answer in either is enough.', Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/library-3/${k}.html` })), 'K');
pick('library-4', 'The Library page: the ten earlier ones', 'All ten from before, as they were. Like one better than the five new ones? Pick it here; one answer in either pick is enough.', [...old('library-2'), ...old('library')]);
