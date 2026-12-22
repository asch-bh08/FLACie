// Five shorter tops for the phone's Home (4a7), at 360 x 800 and 412 x 915, from ../library/art.js + dial.js + style.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8');
const fonts = /@font-face\{.*?(?=\n)/.exec(read('../playlist-page/a.html'))[0];
const H = '310 high instead of about 420';
const N = {
  a: ['The row is its songs', 'Songs: in the row right under the selector, as covers you swipe sideways. They change as you turn.', `The selector is ${H}. The songs no longer add three long rows under it.`],
  b: ['Songs in a sheet', 'Songs: tap the big cover or the list button and they come up from the bottom. Home’s own row stands under the selector.', `The selector is ${H}, and nothing of it hangs below.`],
  c: ['Two songs, then a row', 'Songs: the first two as short lines, the rest behind the list button. Home’s own row follows with smaller covers.', `The selector is ${H}; with its two songs about 410, where today with three songs it is about 690.`],
  d: ['The cover turns over', 'Songs: on the back of the big cover. Tap it and it turns over and grows over the selector; close it and it turns back.', `The selector is ${H}, also when it is turned over.`],
  e: ['The wheel holds the songs', 'Songs: on the wheel itself. Tap the list button and the small covers become its songs; turn to one and play. The arrow goes back.', `The selector is ${H}, also with the songs on it.`],
};
const js = read('../library/art.js') + read('dial.js');
for (const [k, [n, where, tall]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Home top ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('style.css')}</style></head><body>
<div class="about"><div><b>${k.toUpperCase()}. ${n}</b>${where}<em>${tall}</em></div><div class="seg dev"><button class="on">Small phone</button><button>Big phone</button></div></div><div class="show"><div class="box"><div class="fr"></div></div><div class="box"><div class="fr"></div></div></div>
<script>const K='${k}';\n${js}
document.head.append(Object.assign(document.createElement('style'),{textContent:C.map((u,i)=>'.k'+i+'{background-image:'+u+'}').join('')}));
const fr=[...document.querySelectorAll('.fr')],SZ=[[360,800],[412,915]],M=fr.map((f,i)=>mount(f,...SZ[i])),seg=[...document.querySelectorAll('.seg button')];let dev=0;
const fit=()=>{const w=document.documentElement.clientWidth;fr.forEach((f,i)=>{const z=Math.min(1,(w-28)/SZ[i][0]);f.style.transform='scale('+z+')';f.parentNode.style.cssText='width:'+SZ[i][0]*z+'px;height:'+SZ[i][1]*z+'px';f.parentNode.hidden=w<860&&i!==dev})};
seg.forEach((b,i)=>b.onclick=()=>{dev=i;seg.forEach((x,j)=>x.classList.toggle('on',i===j));fit()});onresize=fit;fit();</script></body></html>`);
fs.writeFileSync(path.join(out, '../../picks/home-short.json'), JSON.stringify({ id: 'home-short', item: '4a7', title: 'Home on the phone, a shorter selector', question: 'Where should the songs of the one you picked go? In all five the big cover sits high in the arc, the buttons stand beside it without words, and a whole row of music shows above the Now Playing bar. Turn the selector to try it.',
  options: Object.entries(N).map(([k, [name, where, tall]]) => ({ key: k.toUpperCase(), name, what: `${where} ${tall}`, mockup: `docs/mockups/home-short/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
