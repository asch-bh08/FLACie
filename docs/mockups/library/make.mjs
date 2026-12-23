// Five Library pages (4a3), phone and PC beside each other, from art.js + app.js + v.js + style.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8');
const fonts = /@font-face\{.*?(?=\n)/.exec(fs.readFileSync(path.join(out, '../playlist-page/a.html'), 'utf8'))[0];   // the app's own fonts, already in the other mockups
const N = {
  a: ['One wall of covers', 'Playlists fill the page as big covers. The words on top swap the wall for albums, artists, songs or genres, so there is hardly any scrolling.'],
  b: ['Every part its own shape', 'One page to scroll: playlists as big covers with one in front, liked songs as a red band, new albums as spines in a crate, artists as circles, radio as a tuning dial.'],
  c: ['The record stand', 'One big cover at a time with its songs right under it. Swipe to the next one; on a PC the covers stand left and the songs right. You never leave the page.'],
  d: ['The mosaic', 'Everything you have on one wall, no headings. Big squares are playlists, small ones albums, circles artists. On the phone, Radio and Import are two bright tiles in it.'],
  e: ['Big words', 'The calmest one: a short list of large words. Tap one and its covers open right under it; playlists are open when you arrive.'],
};
// What is different, as labels on the picture: squad/board/callouts.js draws them
const D = {
  a: {".chips": "Words change the wall", ".grid": "One wall of covers"},
  b: {".big": "One in front", ".band": "Liked is a band", ".crate": "Albums in a crate", ".scale": "Radio is a dial"},
  c: {".reel": "Swipe big covers", ".open": "Its songs, right here"},
  d: {".wall": "Everything on one wall", ".chips": "Show one kind"},
  e: {".wd.on": "Opens under itself", ".wd:nth-of-type(3)": "Large words"},
};
const js = ['art.js', 'app.js', 'v.js'].map(read).join('\n');
for (const [k, [n, what]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Library ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('style.css')}</style></head><body>
<div class="about"><div><b>${k.toUpperCase()}. ${n}</b>${what}</div><div class="seg dev"><button data-d="ph" class="on">Phone</button><button data-d="pc">PC</button></div><div class="seg"><button data-e="" class="on">Full library</button><button data-e="1">Empty library</button></div></div>
<div class="show"><div class="fr ph" id="phf"></div><div class="pcbox" id="pcb"><div class="fr pc" id="pcf"></div></div></div>
<script>window.DIFFS = ${JSON.stringify(Object.fromEntries(Object.entries(D[k]).map(([s, w]) => [`#pcf ${s}|${s}`, w])))}; const K='${k}';\n${js}
document.head.append(Object.assign(document.createElement('style'),{textContent:C.map((u,i)=>'.k'+i+'{background-image:'+u+'}').join('')+P.map((u,i)=>'.q'+i+'{background-image:'+u+'}').join('')}));
const $=i=>document.getElementById(i),fr=[mount($('phf'),false),mount($('pcf'),true)];let dev='ph';
const fit=()=>{const w=document.documentElement.clientWidth,wide=w>=1100,z=wide?Math.min(1,(w-28-390-22)/1360):Math.max(.6,(w-28)/1360);$('phf').hidden=!wide&&dev!=='ph';$('pcb').hidden=!wide&&dev!=='pc';$('pcf').style.transform='scale('+z+')';$('pcb').style.width=Math.min(1360*z,w-28)+'px';$('pcb').style.height=850*z+'px'};
document.querySelectorAll('.seg button').forEach(b=>b.onclick=()=>{[...b.parentNode.children].forEach(x=>x.classList.toggle('on',x===b));if(b.dataset.d){dev=b.dataset.d;fit()}else fr.forEach(f=>f.empty(!!b.dataset.e))});onresize=fit;fit();</script></body></html>`);
fs.writeFileSync(path.join(out, '../../picks/library.json'), JSON.stringify({ id: 'library', item: '4a3', title: 'The Library page', question: 'Which Library? In each one the music comes first and playlists are big covers. Radio and Import show on the phone, and on a PC only while the side menu is closed. Jam and Audio test leave this page. Try the menu button and Empty library.',
  options: Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/library/${k}.html` })), recommend: 'B' }, null, 1) + '\n');
