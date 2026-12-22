// Five ways to fold the in-between text sizes (12, 14, 16, 17 px) into the shared ones (3t3). One template.  node docs/mockups/text-sizes/make.mjs
// The fonts come out of an earlier mockup, so nothing outside the repo is needed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url));
const faces = fs.readFileSync(path.join(out, '../status/a.html'), 'utf8').match(/@font-face\{[^}]+\}/g).join('');
// what each kind of text measures: n name or button, v value or chip, s second line, h explanation, l small label
const TODAY = { n: 15, n2: 14, v: 14, s: 13, h: 14, l: 12, b: 17 };
const V = {
  a: ['Names 15, notes 13', 'What you tap or look for (names, buttons, chips, values) is 15. What explains it is 13. Two sizes, so every page has the same clear order.', { n: 15, n2: 15, v: 15, s: 13, h: 13, l: 11, b: 15 }],
  b: ['Everything a bit smaller', 'All the in-between text goes down to 13; only names in a list stay 15. The most fits on a small phone, chips and menus get narrower.', { n: 15, n2: 13, v: 13, s: 13, h: 13, l: 11, b: 15 }],
  c: ['Everything a bit bigger', 'All the in-between text goes up to 15, explanations and messages too. Easiest to read; pages get a little longer.', { n: 15, n2: 15, v: 15, s: 15, h: 15, l: 13, b: 15 }],
  d: ['One size for all', 'Names and notes are both 14. Only bold and colour tell them apart. The calmest look, with less difference between a name and its note.', { n: 14, n2: 14, v: 14, s: 14, h: 14, l: 11, b: 14 }],
  e: ['Bigger on phones only', 'On a phone names are 17 and notes 14, as phone apps do; a computer keeps 15 and 13. Fewer rows fit on a phone page.', { n: 17, n2: 17, v: 15, s: 14, h: 14, l: 12, b: 17 }],
};
const vars = (o) => Object.entries(o).map(([k, x]) => `--${k}:${x}px`).join(';');
const cov = (i) => `<i class="cv" style="background:linear-gradient(${i * 47}deg,hsl(${i * 67} 55% 58%),hsl(${i * 67 + 50} 45% 26%))"></i>`;
const row = (i, n, s, v = '') => `<button class="row">${cov(i)}<span><b class="n">${n}</b><em class="s">${s}</em></span><u class="s">${v}</u></button>`;
const set = (n, h, v) => `<button class="set" ${v === '' ? 'data-t' : ''}><span><b class="n">${n}</b><em class="h">${h}</em></span>${v === '' ? '<i class="sw on"></i>' : `<u class="v">${v}</u>`}</button>`;
const kv = (k, v) => `<dt class="h">${k}</dt><dd class="v">${v}</dd>`;
const P = {
  Songs: `<h1>Songs</h1><div class="chips"><button class="chip v on">All</button><button class="chip v">Liked</button><button class="chip v">Lossless</button><button class="chip v">Offline</button></div>${[['Northern Glass', 'Mira Lund', '3:41'], ['Paper Lanterns', 'The Quiet Hours', '4:08'], ['Slow Tide', 'Ada Verne', '5:12'], ['Everything You Said Before the Rain', 'Juno Park, Theo Marsh', '3:27'], ['Halogen', 'Night Ferry', '2:59'], ['Copper Sky', 'Mira Lund', '4:20'], ['Little Engines', 'Oslo Radio Club', '3:33']].map((r, i) => row(i + 1, ...r)).join('')}`,
  Radio: `<h1>Live radio</h1><p class="h">Real stations, streaming now.</p><div class="tiles">${[['Harbour FM', 'Slow Tide, Ada Verne'], ['Dance North', 'Halogen, Night Ferry'], ['Jazz After Dark', 'Blue Kitchen, Trio Sol'], ['Classic Rock 88', 'Ad break']].map((r, i) => `<button class="tile">${cov(i + 9)}<b class="n2">${r[0]}</b><em class="s">${r[1]}</em></button>`).join('')}</div>`,
  Menu: `<div class="sheet"><div class="hd">${cov(3)}<span><b class="b">Slow Tide</b><em class="s">Ada Verne</em></span></div>${[['Play next', ''], ['Add to playlist', ''], ['Go to album', 'Low Water'], ['Speed', '1.0x'], ['Sleep timer', '30 min'], ['Equaliser', 'Warm'], ['Save offline', '']].map((r) => `<button class="mi"><b class="n">${r[0]}</b><u class="v">${r[1]}</u></button>`).join('')}</div>`,
  Settings: `<h1>Settings</h1><h2 class="l">Sound</h2>${set('Crossfade', 'The end of a song runs into the next one.', '6 s')}${set('Same loudness', 'Quiet and loud songs play at one level.', '')}${set('Quality away from home', 'Smaller files on mobile data.', 'Good')}<h2 class="l">Downloads</h2>${set('Wi-Fi only', 'Nothing is saved over mobile data.', '')}${set('Keep liked songs offline', 'New ones are added by themselves.', '')}`,
  Info: `<h1>Slow Tide</h1><h2 class="l">About this song</h2><dl>${kv('Artist', 'Ada Verne')}${kv('Album', 'Low Water')}${kv('Year', '2021')}${kv('Quality', 'FLAC, 24 bit, 96 kHz')}${kv('Length', '5:12')}${kv('Played', '14 times')}</dl><h2 class="l">Why this song</h2><p class="h">You played Northern Glass a lot this week, and people who like it often play this one next.</p>`,
};
const js = `const $$=q=>[...document.querySelectorAll(q)],B=document.body;let tm;document.addEventListener('click',e=>{const t=e.target;let b;
if(b=t.closest('[data-p]')){$$('[data-p]').forEach(x=>x.classList.toggle('on',x===b));$$('.pg').forEach(p=>p.hidden=p.id!==b.dataset.p)}
else if(b=t.closest('[data-w]')){B.classList.toggle('today',b.dataset.w==='today');$$('[data-w]').forEach(x=>x.classList.toggle('on',x===b))}
else if(b=t.closest('.chip')){$$('.chip').forEach(x=>x.classList.toggle('on',x===b))}
else if(b=t.closest('[data-t]'))b.querySelector('.sw').classList.toggle('on');
else if(b=t.closest('.row,.tile,.mi')){const m=document.getElementById('toast');m.firstElementChild.textContent=b.querySelector('b').textContent+(b.matches('.mi')?'':' is playing');m.classList.add('in');clearTimeout(tm);tm=setTimeout(()=>m.classList.remove('in'),1800)}});`;
for (const [k, [name, what, size]] of Object.entries(V)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Text sizes ${k.toUpperCase()}: ${name}</title><style>
${faces}
*{box-sizing:border-box;margin:0}[hidden]{display:none!important}button{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}:focus-visible{outline:2px solid #ffb27a;outline-offset:2px}
body{${vars(size)};background:#08090a;color:#f4f2f6;font:400 15px/1.35 Archivo,sans-serif;display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px}body.today{${vars(TODAY)}}em,u,i{font-style:normal;text-decoration:none}b{font-weight:600}
.n,.n2,.v,.s,.h,.l,.b{transition:font-size .2s cubic-bezier(.2,.8,.2,1)}.n{font-size:var(--n)}.n2{font-size:var(--n2)}.v{font-size:var(--v)}.s{font-size:var(--s);color:#aaa5b2}.h{font-size:var(--h);color:#aaa5b2}.b{font-size:var(--b)}.l{font-size:var(--l)}
.about{max-width:392px;color:#aaa5b2}.about b{display:block;color:#f4f2f6;font-size:18px}
.ctl{width:min(100%,392px);display:grid;grid-template-columns:1fr 1fr;gap:6px}.tabs{grid-template-columns:repeat(5,1fr)}.ctl button{height:44px;border-radius:12px;background:#ffffff10;font-size:13px;text-align:center}.ctl .on{background:#ffffff2e}.ctl [data-w].on{background:#ffb27a;color:#2b1405}
.ph{position:relative;width:min(100%,392px);height:660px;background:#111416;border-radius:28px;overflow:hidden;box-shadow:0 0 0 1px #ffffff1c}.pg{position:absolute;inset:0;overflow-y:auto;padding:22px 18px}
h1{font:400 32px/1.1 Instr,serif;margin-bottom:12px}h2{font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:#aaa5b2;margin:16px 0 6px}
.cv{flex:none;width:48px;height:48px;border-radius:10px}.row,.set,.mi,.hd{display:flex;align-items:center;gap:12px;width:100%;min-height:62px}.row span,.set span,.hd span{flex:1;min-width:0}.row em,.set em,.hd em,.tile em,.tile b{display:block}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}.chip{padding:0 14px;min-height:40px;border-radius:12px;background:#ffffff12}.chip.on{background:#ffb27a;color:#2b1405}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:16px 12px;margin-top:14px}.tile .cv{display:block;width:100%;height:auto;aspect-ratio:1;border-radius:16px;margin-bottom:8px}
.set{padding:9px 0;border-bottom:1px solid #ffffff12}.sw{flex:none;width:46px;height:28px;border-radius:14px;background:#ffffff24;position:relative;transition:background .15s}.sw:after{content:"";position:absolute;left:3px;top:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .15s}.sw.on{background:#c9713a}.sw.on:after{transform:translateX(18px)}
.sheet{position:absolute;left:0;right:0;bottom:0;background:#1d2124;border-radius:24px 24px 0 0;padding:14px 18px 18px}.mi{min-height:52px;justify-content:space-between;border-top:1px solid #ffffff12}.mi u{color:#aaa5b2}.mi b{font-weight:500}
dl{display:grid;grid-template-columns:92px 1fr;gap:9px 14px}dd{margin:0}
#toast{position:absolute;left:50%;bottom:22px;transform:translate(-50%,80px);opacity:0;background:#f4f2f6;color:#17171e;border-radius:14px;padding:12px 16px;max-width:88%;transition:transform .2s,opacity .2s}#toast.in{transform:translate(-50%,0);opacity:1}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><p class="about"><b>${k.toUpperCase()}. ${name}</b>${what}</p>
<div class="ctl"><button data-w="new" class="on">This version</button><button data-w="today">Today</button></div>
<main class="ph">${Object.entries(P).map(([n, h], i) => `<section class="pg" id="${n}" ${i ? 'hidden' : ''}>${h}</section>`).join('')}<div id="toast"><span class="v"></span></div></main>
<nav class="ctl tabs">${Object.keys(P).map((n, i) => `<button data-p="${n}" ${i ? '' : 'class="on"'}>${n}</button>`).join('')}</nav><script>${js}</script></body></html>`);
fs.writeFileSync(path.join(out, '../../picks/text-sizes.json'), JSON.stringify({ id: 'text-sizes', item: '3t3', title: 'Text sizes', question: 'About 70 texts sit between the shared sizes. Which way should they go? Switch between Today and This version on five pages; tap rows to see a message.', options: Object.entries(V).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/text-sizes/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
