// Five ways the theme colour can follow the page (3u8, 3u9), from one template:  node make.mjs <folder with arch.woff2, serif.woff2, serifi.woff2>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), fonts = process.argv[2], b64 = (f) => fs.readFileSync(path.join(fonts, f)).toString('base64');
const V = {
  a: ['Accents only', 'The background stays the normal dark. Buttons, the chosen tab and what is playing take the page\'s colour; the bar keeps the song\'s.'],
  b: ['Glow at the top', 'As A, with a soft light in the page\'s colour behind the title, fading into the normal dark.'],
  c: ['Whole page', 'The whole page is a dark shade of its colour, as if lit by the cover.'],
  d: ['Two lights', 'The page\'s colour from the top and the song\'s from the bottom, meeting in the dark middle.'],
  e: ['One bright thing', 'Everything stays plain; only Play and a thin line on the bar have colour.'],
};
const s = (d, f) => `<svg viewBox="0 0 24 24" width="24" height="24" ${f ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${d}</svg>`;
const I = { play: s('<path d="M7 4.200v15.600L20 12z"/>', 1), pause: s('<rect x="5" y="4" width="5" height="16" rx="1.200"/><rect x="14" y="4" width="5" height="16" rx="1.200"/>', 1), heart: s('<path d="M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z"/>') };
const css = {
  a: '',
  b: '.phone::before{content:"";position:absolute;inset:0;background:radial-gradient(120% 46% at 50% 0,oklch(.42 .1 var(--h)/.75),transparent)}',
  c: '.phone{background:linear-gradient(oklch(.31 .062 var(--h)),oklch(.19 .035 var(--h)))}.tabs{background:oklch(.17 .03 var(--h))}',
  d: '.phone::before{content:"";position:absolute;inset:0;background:radial-gradient(130% 40% at 50% 0,oklch(.42 .1 var(--h)/.7),transparent),radial-gradient(130% 38% at 50% 100%,oklch(.4 .1 var(--s)/.75),transparent)}.tabs{background:#0e1113b0}',
  e: '.phone{--tab:#f4f2f6;--tx:#f4f2f6}.now{background:#1d2023;box-shadow:inset 0 0 0 1px #ffffff1c}.now .pp{background:#ffffff1a;color:#f4f2f6}.now::after{opacity:1}',
};
const page = (k, [n, what]) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Theme colour ${k.toUpperCase()}: ${n}</title><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${b64('arch.woff2')});font-weight:100 900}@font-face{font-family:Instr;src:url(data:font/woff2;base64,${b64('serif.woff2')})}@font-face{font-family:Instr;font-style:italic;src:url(data:font/woff2;base64,${b64('serifi.woff2')})}
@property --h{syntax:'<number>';inherits:true;initial-value:40}@property --s{syntax:'<number>';inherits:true;initial-value:260}
*{box-sizing:border-box;margin:0}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
body{background:#08090a;color:#f4f2f6;font:400 16px/1.35 Archivo,sans-serif;min-height:100dvh;display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px}
.about{max-width:400px;font-size:14px;color:#aaa5b2}.about b{display:block;color:#f4f2f6;font-size:17px;font-weight:600}
.sw{display:flex;gap:8px;align-items:center;font-size:14px;color:#aaa5b2;width:min(100%,392px)}.sw span{flex:1}.sw button{height:44px;min-width:44px;border-radius:12px;opacity:.55}.sw .on{opacity:1;box-shadow:0 0 0 2px #f4f2f6}
.phone{--ac:oklch(.79 .13 var(--h));--on:oklch(.2 .04 var(--h));--sc:oklch(.79 .13 var(--s));--so:oklch(.2 .04 var(--s));--tab:var(--ac);--tx:var(--ac);position:relative;width:min(100%,392px);height:min(780px,calc(100dvh - 170px));min-height:540px;border-radius:30px;overflow:hidden;background:#111416;box-shadow:0 0 0 1px #ffffff24;transition:--h .4s,--s .4s}
.sc{position:absolute;inset:0;overflow-y:auto;padding:22px 0 160px;scrollbar-width:none}.sc::-webkit-scrollbar{display:none}.pg{display:none}.pg.on{display:block}
h1{font:400 34px/1.06 Instr;padding:0 16px}h1 i{font-style:italic}h2{font:400 24px/1.1 Instr;padding:18px 16px 8px}.mt{color:#b9b4c0;font-size:14px;padding:4px 16px 0}
.hd{display:flex;gap:16px;align-items:center;padding:0 16px}.hd i{width:116px;height:116px;border-radius:14px;flex:none}.hd h1,.hd .mt{padding-left:0;padding-right:0}
.act{display:flex;gap:10px;padding:14px 16px 6px;align-items:center}.play{height:52px;padding:0 26px;border-radius:18px;background:var(--ac);color:var(--on);display:flex;align-items:center;gap:8px;font-weight:600;transition:transform .14s}.play:active{transform:scale(.95)}.ib{width:52px;height:52px;border-radius:18px;background:#ffffff14;display:grid;place-items:center}.ib.on{color:var(--tx)}
.row{display:flex;align-items:center;gap:12px;width:100%;height:60px;padding:0 16px;text-align:left}.row:hover{background:#ffffff0a}.row i{width:44px;height:44px;border-radius:8px;flex:none}.row span{flex:1}.row b{display:block;font-weight:500}.row small{color:#b9b4c0;font-size:14px}.row.on b{color:var(--tx)}
.gr{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;padding:0 16px}.gr button{text-align:left;font-size:14px}.gr i{display:block;aspect-ratio:1;border-radius:12px;margin-bottom:6px}.gr .rd i{border-radius:50%}
.sl{padding:12px 16px;display:grid;gap:8px}.sl input{width:100%;height:32px;accent-color:var(--ac)}
.now{position:absolute;z-index:4;left:12px;right:12px;bottom:82px;height:64px;border-radius:22px;background:color-mix(in oklab,oklch(.34 .06 var(--s)),#111416 20%);box-shadow:inset 0 0 0 1px #ffffff24,0 8px 20px #0008;display:flex;align-items:center;gap:10px;padding:0 10px;overflow:hidden}.now::after{content:"";position:absolute;left:0;bottom:0;height:3px;width:46%;background:var(--sc);opacity:0}.now i{width:46px;height:46px;border-radius:10px}.now span{flex:1}.now b{display:block;font:400 21px/1.1 Instr}.now small{color:#c4bfcb;font-size:14px}.now .pp{width:46px;height:46px;border-radius:15px;background:var(--sc);color:var(--so);display:grid;place-items:center}
.tabs{position:absolute;z-index:4;left:0;right:0;bottom:0;height:74px;background:#0e1113;display:flex;padding:6px 8px 10px;border-top:1px solid #ffffff14}.tabs button{flex:1;font-size:13px;color:#b9b4c0;border-radius:16px}.tabs .on{background:color-mix(in srgb,var(--tab) 15%,transparent);color:var(--tab)}
${css[k]}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><div class="about"><b>${k.toUpperCase()}. ${n}</b>${what}</div><div class="sw" id="sw"><span>Song playing</span></div><div class="phone" id="ph"><div class="sc">
<div class="pg on" data-p="home"><h1>Good evening</h1><h2>Open an album</h2><div class="gr" id="al"></div><h2>Stations</h2><div class="gr" id="st"></div></div>
<div class="pg" data-p="album"><div class="hd"><i id="ac"></i><div><h1 id="an"></h1><p class="mt" id="ar"></p></div></div><div class="act"><button class="play">${I.play}Play</button><button class="ib" aria-label="Like">${I.heart}</button></div><div id="ls"></div></div>
<div class="pg" data-p="radio"><div class="hd"><i id="rc" style="border-radius:50%"></i><div><h1 id="rn"></h1><p class="mt">On air now</p></div></div><div class="act"><button class="play">${I.play}Listen</button><button class="ib" aria-label="Like">${I.heart}</button></div><h2>More stations</h2><div class="gr" id="s2"></div></div>
<div class="pg" data-p="test"><h1>Audio <i>test</i></h1><p class="mt">No cover here, so it wears the song's colour.</p><div class="sl"><label>Low notes<input type="range" value="64" aria-label="Low notes"></label><label>High notes<input type="range" value="38" aria-label="High notes"></label></div><div class="act"><button class="play">${I.play}Start</button></div></div>
</div><div class="now"><i id="nc"></i><span><b id="nt"></b><small id="na"></small></span><button class="pp" aria-label="Pause">${I.pause}</button></div><div class="tabs">${[['home', 'Home'], ['album', 'Album'], ['radio', 'Radio'], ['test', 'Audio test']].map(([p, t]) => `<button data-go="${p}">${t}</button>`).join('')}</div></div>
<script>const $=i=>document.getElementById(i),art=(h,t)=>['radial-gradient(circle at 70% 30%,oklch(.88 .1 H) 0 16%,transparent 17%),linear-gradient(150deg,oklch(.62 .19 H),oklch(.28 .09 J))','repeating-linear-gradient(120deg,oklch(.56 .17 H) 0 22px,oklch(.3 .1 J) 22px 44px)','conic-gradient(from 90deg at 50% 50%,oklch(.62 .16 H),oklch(.3 .08 J),oklch(.84 .1 H),oklch(.62 .16 H))'][t].replaceAll('H',h).replaceAll('J',h+30);
const A=[['Fat of the Land','The Prodigy',45,0],['Blue Lines','Massive Attack',262,1],['Insides','Orbital',150,2]],R=[['Kiss Dance',350,1],['Rinse',100,0],['Jazz FM',225,2]],S=[['Glue','Bicep',255,0],['Breathe','The Prodigy',52,0],['Teardrop','Massive Attack',330,2]];let cur='home',al=0,st=0,so=0;
// the rule: the page's own colour; Home and pages without a cover take the song's. The bar keeps the song's, unless the two are nearly the same: then they are one.
const far=(a,b)=>Math.abs((a-b+540)%360-180),paint=()=>{const song=S[so][2],pg=cur=='album'?A[al][2]:cur=='radio'?R[st][1]:song;$('ph').style.setProperty('--h',pg);$('ph').style.setProperty('--s',far(pg,song)<25?pg:song);
document.querySelectorAll('.pg').forEach(e=>e.classList.toggle('on',e.dataset.p==cur));document.querySelectorAll('[data-go]').forEach(e=>e.classList.toggle('on',e.dataset.go==cur));$('an').textContent=A[al][0];$('ar').textContent=A[al][1];$('ac').style.background=art(A[al][2],A[al][3]);$('rn').textContent=R[st][0];$('rc').style.background=art(R[st][1],R[st][2]);$('nt').textContent=S[so][0];$('na').textContent=S[so][1];$('nc').style.background=art(S[so][2],S[so][3]);[...$('sw').querySelectorAll('button')].forEach((b,i)=>b.classList.toggle('on',i==so))};
const tile=(box,n,h,t,f,c)=>{const b=document.createElement('button');b.className=c;b.innerHTML='<i></i>'+n;b.firstChild.style.background=art(h,t);b.onclick=f;$(box).append(b)};
A.forEach((a,i)=>tile('al',a[0],a[2],a[3],()=>{al=i;cur='album';paint()},''));for(const b of ['st','s2'])R.forEach((r,i)=>tile(b,r[0],r[1],r[2],()=>{st=i;cur='radio';paint()},'rd'));
S.forEach((x,i)=>{const b=document.createElement('button');b.style.background=art(x[2],x[3]);b.setAttribute('aria-label',x[0]);b.onclick=()=>{so=i;paint()};$('sw').append(b)});
['Track one','Track two','Track three','Track four','Track five'].forEach((t,i)=>{const b=document.createElement('button');b.className='row'+(i==1?' on':'');b.innerHTML='<span><b>'+t+'</b><small>'+(3+i%3)+':'+(12+i*9)+'</small></span>';b.onclick=()=>[...$('ls').children].forEach(r=>r.classList.toggle('on',r==b));$('ls').append(b)});
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]');if(g){cur=g.dataset.go;paint()}const h=e.target.closest('.ib');if(h)h.classList.toggle('on')});paint();</script></body></html>`;
for (const [k, x] of Object.entries(V)) fs.writeFileSync(path.join(out, `${k}.html`), page(k, x));
fs.writeFileSync(path.join(out, '..', '..', 'picks', 'theme-colour.json'), JSON.stringify({ id: 'theme-colour', item: '3u8', title: 'The theme colour', question: 'How much should a page wear its colour? In all five the page follows its own cover or station, Home and plain pages follow the song, the bar keeps the song\'s colour, and two colours that are nearly the same become one. Try the pages and the songs.',
  options: Object.entries(V).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/theme-colour/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
