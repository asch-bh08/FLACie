// Lyrics (5) and visualisers (5) for 3t1, from one player:  node make.mjs <folder with arch.woff2, serif.woff2, serifi.woff2>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), fonts = process.argv[2], b64 = (f) => fs.readFileSync(path.join(fonts, f)).toString('base64');
const L = {
  a: ['Word fill', 'Each word fills with light as it is sung. The line sits still while it fills, then the page glides up once.'],
  b: ['Soft focus', 'The line being sung is large and sharp. The further a line is, the softer and smaller it gets.'],
  c: ['One line at a time', 'Only this line, very large, with the next one small under it. Words rise in as they are sung.'],
  d: ['Moving light', 'The page never jumps: it moves at an even pace, and a warm light rests on the line being sung.'],
  e: ['Word pop', 'Words lift a little as they are sung and settle again. Good for fast songs.'],
};
const G = {
  a: ['Ribbons', 'Three smooth ribbons of the cover\'s colours that swell with the bass.'],
  b: ['Breathing cover', 'The cover itself, with light spilling out behind it on every beat.'],
  c: ['Round bars', 'Fine bars in a ring round the cover, tall where the sound is loud.'],
  d: ['Landscape', 'The last seconds of sound as hills that roll away from you.'],
  e: ['Drops', 'Each beat drops a ring on still water. Quiet songs stay almost still.'],
};
const LINES = ['Streetlights hum a borrowed tune', 'We drove until the morning came', 'You kept the window halfway down', 'And sang the wrong words just the same', 'Hold the night a little longer', 'Let the radio run slow', 'Every road we never followed', 'Still remembers where we go', 'Hold the night a little longer', 'There is somewhere left to go'];
const css = `@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${b64('arch.woff2')});font-weight:100 900}@font-face{font-family:Instr;src:url(data:font/woff2;base64,${b64('serif.woff2')})}@font-face{font-family:Instr;font-style:italic;src:url(data:font/woff2;base64,${b64('serifi.woff2')})}
*{box-sizing:border-box;margin:0}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
body{background:#08090a;color:#f4f2f6;font:400 16px/1.35 Archivo,sans-serif;min-height:100dvh;display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px}
.about{max-width:400px;font-size:14px;color:#aaa5b2}.about b{display:block;color:#f4f2f6;font-size:17px;font-weight:600}
.phone{position:relative;width:min(100%,392px);height:min(800px,calc(100dvh - 96px));min-height:560px;border-radius:30px;overflow:hidden;background:linear-gradient(#5a2438,#1b1016 62%);box-shadow:0 0 0 1px #ffffff24}
.foot{position:absolute;left:0;right:0;bottom:0;padding:14px 20px 22px;background:linear-gradient(transparent,#1b1016 26%);z-index:4}.song{display:flex;align-items:center;gap:12px}.song i{width:44px;height:44px;border-radius:8px;background:conic-gradient(from 210deg at 42% 58%,#ff7a59,#7c2a5e,#ffb37a,#ff7a59)}.song span{flex:1}.song b{display:block;font:400 22px/1.1 Instr}.song small{color:#d9c4cd;font-size:14px}.pp{width:56px;height:56px;border-radius:18px;background:#ff9a73;color:#25100c;display:grid;place-items:center}
input{width:100%;height:30px;margin-top:8px;accent-color:#ff9a73}.view{position:absolute;inset:0 0 128px}`;
const shell = (title, k, [name, what], more, body, js) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} ${k.toUpperCase()}: ${name}</title><style>${css}${more}</style></head><body><div class="about"><b>${k.toUpperCase()}. ${name}</b>${what}</div><div class="phone v-${k}">${body}<div class="foot"><div class="song"><i></i><span><b>Halfway <i style="all:unset;font-style:italic">Down</i></b><small>The Night Bus</small></span><button class="pp" id="pp" aria-label="Play or pause"></button></div><input type="range" id="sk" min="0" max="30" step=".01" value="0" aria-label="Seek"></div></div>
<script>const $=i=>document.getElementById(i),IC=['<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.2v15.6L20 12z"/></svg>','<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.2"/><rect x="14" y="4" width="5" height="16" rx="1.2"/></svg>'];
let on=true,t=0,last=0;const calm=matchMedia('(prefers-reduced-motion:reduce)').matches;$('pp').innerHTML=IC[1];$('pp').onclick=()=>{on=!on;$('pp').innerHTML=IC[+on]};$('sk').oninput=e=>{t=+e.target.value};
${js}
let held=false;$('sk').onpointerdown=()=>held=true;addEventListener('pointerup',()=>held=false);const tick=n=>{const dt=Math.min(.05,(n-last)/1000||0);last=n;if(on&&!held)t=(t+dt)%30;if(!held)$('sk').value=t;draw(t,dt);requestAnimationFrame(tick)};requestAnimationFrame(tick);</script></body></html>`;
// ---- lyrics: ten lines of three seconds; a line's words share its first 2.4 seconds
const lcss = `.view{overflow:hidden;-webkit-mask:linear-gradient(transparent,#000 16%,#000 82%,transparent);mask:linear-gradient(transparent,#000 16%,#000 82%,transparent)}.ln{position:absolute;left:24px;right:24px;top:0;font-weight:700;font-size:30px;line-height:1.2;transform-origin:0 50%;will-change:transform,opacity;cursor:pointer}.w{display:inline-block;white-space:pre}
.v-a .w{color:transparent;background:linear-gradient(90deg,#fff 45%,#ffffff57 55%) no-repeat 100% 0/220% 100%;-webkit-background-clip:text;background-clip:text}
.v-c .ln{font:400 58px/1.06 Instr}.v-c .w{transition:none}.nx{position:absolute;left:24px;right:24px;bottom:26px;color:#e3cfd7;font-size:18px}
.v-d .view::before{content:"";position:absolute;left:-20%;right:-20%;top:calc(42% - 80px);height:190px;background:radial-gradient(closest-side,#ff9a7352,transparent)}.v-e .w{color:#ffffff66}`;
const ljs = (k) => `const LN=${JSON.stringify(LINES)},v='${k}',view=$('view'),els=LN.map((l,i)=>{const d=document.createElement('div');d.className='ln';d.innerHTML=l.split(' ').map(w=>'<span class="w">'+w+' </span>').join('');d.onclick=()=>{t=i*3};view.append(d);return{d,w:[...d.children],h:0,y:0}});
let H=0;const lay=()=>{H=view.clientHeight;let y=0;els.forEach(e=>{e.h=e.d.offsetHeight;e.y=y;y+=e.h+(v=='b'?26:22)})};lay();addEventListener('resize',lay);if(document.fonts)document.fonts.ready.then(lay);
const cl=x=>Math.max(0,Math.min(1,x)),ease=x=>1-Math.pow(1-x,3),sm=x=>x*x*(3-2*x);let pos=0;
const draw=(t,dt)=>{const c=Math.min(9,Math.floor(t/3)),p=t/3-c,E=els[c],N=els[Math.min(9,c+1)];
const wp=(i,n)=>cl((p*3-.1-i*(2.3/n))/(2.3/n));
if(v=='c'){els.forEach((e,i)=>{const cur=i==c;e.d.style.visibility=cur?'visible':'hidden';if(cur){e.d.style.transform='translateY('+(H*.46-e.h/2-(p>.93?sm((p-.93)/.07)*30:0))+'px)';e.d.style.opacity=p>.93?1-(p-.93)/.07:1;e.w.forEach((w,j)=>{const k=ease(cl((p*3-j*(2.1/e.w.length))/.4));w.style.opacity=k;w.style.transform=calm?'none':'translateY('+(1-k)*26+'px)'})}});$('nx').textContent=c<9?LN[c+1]:'';return}
let goal;if(v=='d')goal=E.y+E.h/2+(N.y+N.h/2-E.y-E.h/2)*p;else{const g=v=='b'?.22:.14;goal=E.y+E.h/2+(p>1-g?sm((p-1+g)/g):0)*(N.y+N.h/2-E.y-E.h/2)}
pos=calm||Math.abs(goal-pos)>H?goal:pos+(goal-pos)*Math.min(1,dt*(v=='d'?14:18));
els.forEach((e,i)=>{const y=e.y-pos+H*.42,far=Math.abs(y+e.h/2-H*.42)/H,near=1-cl(Math.abs(y+e.h/2-H*.42)/70);let s=1,o=.42;
if(v=='b'){s=.74+.26*sm(near);o=Math.max(.22,1-far*2.1);e.d.style.filter=calm?'none':'blur('+Math.max(0,far*7-.35).toFixed(1)+'px)'}else if(v=='d')o=.36+.64*sm(near);else o=i==c?1:i<c?.4:v=='a'?.85:.8;
e.d.style.transform='translateY('+y+'px) scale('+s+')';e.d.style.opacity=o;
if(v=='a')e.w.forEach((w,j)=>{const k=i<c?1:i>c?0:wp(j,e.w.length);w.style.backgroundPositionX=(100-k*100)+'%'});
if(v=='e')e.w.forEach((w,j)=>{const k=i<c?1:i>c?0:wp(j,e.w.length),up=Math.sin(k*Math.PI);w.style.color=k>0?'#fff':'#ffffff66';w.style.transform=calm?'none':'translateY('+(-up*7)+'px) scale('+(1+up*.07)+')'})})};`;
// ---- visualisers: a made-up 120 bpm song (kick, hats, a slow swell), drawn on one canvas
const gjs = (k) => `const v='${k}',cv=$('cv'),x=cv.getContext('2d');let W=0,H=0;const fit=()=>{const r=Math.min(2,devicePixelRatio||1);W=cv.clientWidth;H=cv.clientHeight;cv.width=W*r;cv.height=H*r;x.setTransform(r,0,0,r,0,0)};fit();addEventListener('resize',fit);
const kick=t=>Math.exp(-((t*2)%2)*3.4),hat=t=>Math.exp(-((t*4+1)%2)*6),swell=t=>.55+.45*Math.sin(t*.6),band=(i,n,t)=>{const f=i/n;return Math.max(.03,(1-f)*(1-f)*kick(t)*.95+Math.exp(-Math.pow((f-.35)*4,2))*(.3+.3*Math.sin(t*2.3+i*.7))*swell(t)+f*hat(t)*.45*(.6+.4*Math.sin(i*2.1+t*3)))};
let e=0,rings=[],hills=[],beat=-1,ha=0;const C=['#ff7a59','#ffb37a','#b0467c'],cover=(cx,cy,s,r)=>{const g=x.createConicGradient(3.6,cx-s*.08,cy+s*.08);g.addColorStop(0,'#ff7a59');g.addColorStop(.35,'#7c2a5e');g.addColorStop(.7,'#ffb37a');g.addColorStop(1,'#ff7a59');x.fillStyle=g;x.beginPath();x.roundRect(cx-s/2,cy-s/2,s,s,r);x.fill()};
const draw=(t,dt)=>{const live=on?1:0,k=kick(t)*live;e+=(k-e)*Math.min(1,dt*(k>e?30:7));x.clearRect(0,0,W,H);const cx=W/2,cy=H*.46;
if(v=='a'){for(let r=0;r<3;r++){x.beginPath();const a=(26+e*70*(1-r*.22)+r*10)*(calm?.4:1);for(let i=0;i<=W;i+=6){const f=i/W,en=Math.sin(f*Math.PI);const y=cy+(r-1)*26+Math.sin(f*5.2+t*(1.1+r*.35)+r*1.9)*a*en+Math.sin(f*11-t*1.7+r)*a*.28*en;i?x.lineTo(i,y):x.moveTo(i,y)}for(let i=W;i>=0;i-=6){const f=i/W,en=Math.sin(f*Math.PI);x.lineTo(i,cy+(r-1)*26+Math.sin(f*5.2+t*(1.1+r*.35)+r*1.9+.5)*a*en+Math.sin(f*11-t*1.7+r)*a*.28*en+4+en*22)}x.closePath();const g=x.createLinearGradient(0,0,W,0);g.addColorStop(0,C[r]+'00');g.addColorStop(.5,C[r]+'d0');g.addColorStop(1,C[r]+'00');x.fillStyle=g;x.fill()}}
if(v=='b'){const s=Math.min(W*.66,H*.5)*(1+(calm?0:e*.035));for(const[q,o]of[[1.95,.5],[1.5,.7]]){const R=s*q*(.62+e*.2),g=x.createRadialGradient(cx,cy,s*.3,cx,cy,R);g.addColorStop(0,'rgba(255,140,96,'+(o*(.35+e*.65))+')');g.addColorStop(1,'rgba(255,140,96,0)');x.fillStyle=g;x.fillRect(0,0,W,H)}cover(cx,cy,s,22)}
if(v=='c'){const s=Math.min(W*.44,H*.34),R=s*.8,n=96;cover(cx,cy,s,22);x.lineCap='round';x.lineWidth=3;for(let i=0;i<n;i++){const m=i<n/2?i:n-1-i,l=4+band(m,n/2,t)*54*(live||.08),a=i/n*Math.PI*2+Math.PI/2;x.strokeStyle='hsl('+(14+m*.55)+' 100% '+(66+m*.2)+'%)';x.beginPath();x.moveTo(cx+Math.cos(a)*R,cy+Math.sin(a)*R);x.lineTo(cx+Math.cos(a)*(R+l),cy+Math.sin(a)*(R+l));x.stroke()}}
if(v=='d'){ha+=dt*live*9;while(ha>=1||hills.length<26){if(ha>=1)ha--;hills.unshift(Array.from({length:34},(_,i)=>band(Math.abs(i-16.5),17,t)*(.5+.5*Math.sin(i*1.7+t*5)**2)));if(hills.length>27)hills.pop()}for(let r=hills.length-1;r>=0;r--){const d=(r+ha)/26,z=Math.pow(1-d,1.7),y=H*.3+z*H*.62,w=W*(.5+z*.75);x.beginPath();x.moveTo(cx-w/2,y);hills[r].forEach((h,i)=>{x.lineTo(cx-w/2+i/33*w,y-h*110*(.25+z*.75)*Math.sin(i/33*Math.PI))});x.lineTo(cx+w/2,y);x.fillStyle='#24131b';x.fill();x.strokeStyle='rgba(255,'+Math.round(130+d*70)+',110,'+(.15+z*.85)+')';x.lineWidth=1+z*1.4;x.stroke()}}
if(v=='e'){const b=Math.floor(t);if(on&&b!=beat){beat=b;rings.push({x:cx+Math.sin(b*2.4)*W*.24,y:cy+Math.cos(b*1.7)*H*.2,a:0})}rings=rings.filter(r=>(r.a+=dt*live)<4.2);for(const r of rings)for(let j=0;j<3;j++){const q=r.a-j*.28;if(q<=0)continue;const R=q*W*.24,o=Math.max(0,1-q/3.6)*(1-j*.28);x.strokeStyle='rgba(255,'+(170-j*20)+',130,'+o*.9+')';x.lineWidth=2.4-j*.6;x.beginPath();x.ellipse(r.x,r.y,R,R*.42,0,0,7);x.stroke()}}};`;
const picks = [['lyrics', 'Lyrics', L, (k) => shell('Lyrics', k, L[k], lcss, `<div class="view" id="view"></div>${k === 'c' ? '<div class="view" style="pointer-events:none;-webkit-mask:none;mask:none"><div class="nx" id="nx"></div></div>' : ''}`, ljs(k)), { id: 'lyrics-line', title: 'How lyrics move', question: 'How should the line being sung look and move? Tap a line to jump to it. On songs without word timings, whole lines light up instead.', recommend: 'A' }],
  ['visualiser', 'Visualiser', G, (k) => shell('Visualiser', k, G[k], 'canvas{position:absolute;inset:0;width:100%;height:100%}', '<div class="view"><canvas id="cv"></canvas></div>', gjs(k)), { id: 'visualiser', title: 'The visualizer', question: 'Which should be the main visualizer? The others you like can stay as extra ones: say so in the notes.', recommend: 'B' }]];
for (const [dir, , set, make, q] of picks) {
  for (const k of Object.keys(set)) fs.writeFileSync(path.join(root, dir, `${k}.html`), make(k));
  fs.writeFileSync(path.join(root, '..', 'picks', `${q.id}.json`), JSON.stringify({ id: q.id, item: '3t1', title: q.title, question: q.question, options: Object.entries(set).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/${dir}/${k}.html` })), recommend: q.recommend }, null, 1) + '\n');
}
