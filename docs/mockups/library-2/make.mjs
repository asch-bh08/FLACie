// The Library page, round two (4a3): built from ../library plus v2.js and style2.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8').replace(/\r\n/g, '\n');
const N = {
  f: ['Today’s page, in order', 'Full covers: playlists. Small preview: Liked, Recently played, New songs and Mixes, in today’s cards with real covers for the icon. Only words: Artists, Albums, Songs, Genres.'],
  g: ['The wall plus an All page', 'The words on top from the first round’s A stay. All shows full covers for playlists, one line of small covers for Liked, Albums and Artists, and only words for the rest.'],
  h: ['Boxes by weight', 'Today’s boxes, but sized by what matters: one big box with playlist covers, four middle ones with a preview, four small ones with only a name and a number.'],
  i: ['Wall and side column', 'Playlists as a wall. Beside it on a PC, below it on the phone: Liked, your last three songs and small previews. Artists, Albums, Songs and Genres are only words.'],
  j: ['Covers, then one list', 'One row of extra big playlist covers to swipe. Under it one calm list: the top four lines show a preview at the end, the last four are only words.'],
};
// What is different, as labels on the picture (4c2): squad/board/callouts.js draws them.
const D = {
  f: { '.grid.pw': 'Big playlist covers', '.pres': 'Four boxes, small covers', '.words': 'Only words' },
  g: { '.chips': 'Tabs on top', '.grid.pw': 'Playlists', '.strip2': 'Rows of small covers' },
  h: { '.b1': 'One big box', '.b2': 'Middle boxes', '.b3': 'Small boxes' },
  i: { '.grid.pw': 'Wall of playlists', '.duo aside': 'The rest beside it' },
  j: { '.shelf': 'Swipe big covers', '.list2': 'One list' },
};
const js = ['../library/art.js', '../library/app.js', '../library/v.js', 'v2.js'].map(read).join('\n'), base = read('../library/a.html');
const fonts = /@font-face\{.*?(?=\n)/.exec(base)[0], tail = base.slice(base.indexOf('\ndocument.head.append(Object.assign'));
for (const [k, [n]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Library ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('../library/style.css')}\n${read('style2.css')}</style></head><body>
<div class="about"><div><b>${k.toUpperCase()}. ${n}</b></div><div class="seg dev"><button data-d="ph" class="on">Phone</button><button data-d="pc">PC</button></div><div class="seg"><button data-e="" class="on">Full library</button><button data-e="1">Empty library</button></div></div>
<div class="show"><div class="fr ph" id="phf"></div><div class="pcbox" id="pcb"><div class="fr pc" id="pcf"></div></div></div>
<script>window.DIFFS = ${JSON.stringify(Object.fromEntries(Object.entries(D[k]).map(([s, w]) => [`#pcf ${s}|${s}`, w])))}; const K='${k}';\n${js}${tail}`);
fs.writeFileSync(path.join(out, '../../picks/library-2.json'), JSON.stringify({ id: 'library-2', item: '4a3', title: 'The Library page, round two', question: 'Closer to today’s page, with the covers of the first round’s A and a clear order: what gets full covers, a small preview, or only words. Which split? Stations from your music has its own icon now, a note going round, on the phone or with the side menu closed.',
  options: Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/library-2/${k}.html` })), recommend: 'F' }, null, 1) + '\n');
