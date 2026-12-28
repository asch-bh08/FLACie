// FLACie's own icons (IconSet.g.cs) and the real bar: More, Devices, DJ, Mic, Up next | the play buttons | Like, EQ, Volume. Nothing left out, nothing added but the words.
const IC={"more": "<circle cx=\"5\" cy=\"12\" r=\"1.7\"/><circle cx=\"12\" cy=\"12\" r=\"1.7\"/><circle cx=\"19\" cy=\"12\" r=\"1.7\"/>", "devices": "<rect x=\"5\" y=\"2.5\" width=\"14\" height=\"19\" rx=\"2.5\"/><circle cx=\"12\" cy=\"15\" r=\"3\"/><path d=\"M12 7h.01\"/>", "dj": "<path d=\"M3.8 11.5a8.2 8.2 0 0 1 16.4 0\"/><rect x=\"2.9\" y=\"11\" width=\"4.3\" height=\"6.7\" rx=\"1.4\"/><rect x=\"16.8\" y=\"11\" width=\"4.3\" height=\"6.7\" rx=\"1.4\"/><path d=\"M19 17.8Q19 21.1 14.6 21.1\"/><circle cx=\"13.4\" cy=\"21.1\" r=\"1.1\"/>", "mic": "<rect x=\"9\" y=\"3\" width=\"6\" height=\"11\" rx=\"3\"/><path d=\"M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8\"/>", "heart": "<path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21.2l7.8-7.7 1-1.1a5.5 5.5 0 0 0 0-7.8z\"/>", "eq": "<path d=\"M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6\"/>", "volume": "<path d=\"M11 5 6 9H3v6h3l5 4z\"/><path d=\"M15.5 8.5a5 5 0 0 1 0 7\"/><path d=\"M18.5 5.5a9 9 0 0 1 0 13\"/>", "shuffle": "<path d=\"M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5\"/>", "prev": "<path d=\"M18 5.5v13a1 1 0 0 1-1.55.83L7 13.8v4.7a1 1 0 0 1-2 0v-13a1 1 0 0 1 2 0v4.7l9.45-5.53A1 1 0 0 1 18 5.5z\"/>", "pause": "<rect x=\"6\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/><rect x=\"14\" y=\"4\" width=\"4\" height=\"16\" rx=\"1\"/>", "next": "<path d=\"M6 5.5v13a1 1 0 0 0 1.55.83L17 13.8v4.7a1 1 0 0 0 2 0v-13a1 1 0 0 0-2 0v4.7L7.55 4.67A1 1 0 0 0 6 5.5z\"/>", "repeat": "<path d=\"M17 1l4 4-4 4\"/><path d=\"M3 11V9a4 4 0 0 1 4-4h14\"/><path d=\"M7 23l-4-4 4-4\"/><path d=\"M21 13v2a4 4 0 0 1-4 4H3\"/>", "lyrics": "<path d=\"M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z\"/><path d=\"M8 8h8M8 12h5\"/>", "wave": "<path d=\"M3 12h2M7 7v10M11 4v16M15 8v8M19 10v4M22 12h-1\"/>", "info": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 16v-4M12 8h.01\"/>", "queue": "<path d=\"M21 15V6M18.5 18a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 12H3M16 6H3M12 18H3\"/>", "chevron-down": "<path d=\"M6 9l6 6 6-6\"/>"};
const ico=(n,s=24)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="${['prev','next','pause','more'].includes(n)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${IC[n]}</svg>`;
const SAY={you:'play something slower by Mira Vale and keep it going'.split(' '),dj:"Good choice. Here is Paper Boats by Mira Vale, and after that I'll keep it slow for you.".split(' ')};
const k=(i,l,c='',a='')=>`<button class="k ${c}" aria-label="${l}" title="${l}" ${a}>${ico(i,c.includes('big')?34:c.includes('s')&&!c.includes('m')?22:24)}</button>`;
const lane=(w)=>`<span class="lane ${w}"><span class="who">${w==='you'?'You':'DJ'}</span><span class="gl"><span class="tx"></span></span></span>`;
let calm=false,t,slow=1,who='';const el=(q)=>$(q,app);
function glide(w){const g=el(`.lane.${w} .gl`),x=el(`.lane.${w} .tx`);if(!g)return;if('chj'.includes(V)&&!ph){const d=Math.max(0,x.offsetHeight-g.clientHeight);x.style.transform=`translateY(${-d}px)`;return}const d=Math.max(0,x.scrollWidth-g.clientWidth);x.style.transform=`translateX(${-d}px)`;g.classList.toggle('far',d>0)}
// The words' box: where it stands at rest and while someone talks, in the bar's own measures ([left, top, right edge, bottom edge]). In A to C the box IS the mic button.
let up1=true;const own='abc'.includes(V),right4='abcd'.includes(V);
function place(){const low=el('.low'),b=el('.wb');if(!low||ph)return;const o=low.getBoundingClientRect(),R=(q)=>{const r=el(q).getBoundingClientRect();return{l:r.left-o.left,t:r.top-o.top,r:r.right-o.left,b:r.bottom-o.top}};
const m=R('.grp.m'),W=o.width,mr=(W+340)/2,ml=(W-340)/2,vol=up1?56:144,tw=132+vol,top=(o.height-56)/2,bot=top+56,GAP=W<1300?14:24;
const upw=ml-GAP-(right4?198:264);app.style.setProperty('--uw',Math.max(56,upw)+'px');el('.up').classList.toggle('only',upw<160);el('.up').classList.toggle('slim',upw<200);
const e=W-tw-10,L=mr+GAP,mic=[e-56,top,e,bot],tight=e-L<210,hi=[L,top-66,W,bot-66];let rest,say;
if(V==='a'){rest=mic;say=tight?hi:[L,top,e,bot]}
if(V==='b'){rest=[L,top,L+56,bot];say=tight?hi:[L,top,e,bot]}
if(V==='c'){rest=mic;say=[Math.max(e-330,L),bot-150,e,bot]}
if(V==='d'){const q=el('.md');q.style.right=tw+10+'px';rest=[e-52,top+4,e-4,bot-4];say=tight?hi:[L,top,e-66,bot]}
if(V==='e'){rest=[L,top,L+70,bot];say=tight?hi:[L,top,e,bot]}
if(V==='f'){rest=[L,top,L+70,bot];say=[L,top,W,bot]}
if(V==='g'){rest=[0,top-14,W,top-10];say=[0,top-66,W,top-20]}
if(V==='h'){const k=R(who==='dj'||last==='dj'?'[data-k=dj]':'[data-k=mic]'),c=(k.l+k.r)/2;rest=[c-20,top-30,c+20,top-14];say=[Math.max(0,c-60),top-104,Math.max(0,c-60)+360,top-16];b.style.setProperty('--tail',c-Math.max(0,c-60)-8+'px')}
if(V==='i'){rest=[W/2-60,top-10,W/2+60,top+20];say=[W/2-230,top-78,W/2+230,top-22]}
if(V==='j'){const h=el('.hero h1').getBoundingClientRect(),x=h.right-o.left+60;rest=say=[x,h.top-o.top-20,W,h.bottom-o.top+34]}
const p=who?say:rest;b.style.left=p[0]+'px';b.style.top=p[1]+'px';b.style.right=W-p[2]+'px';b.style.bottom=o.height-p[3]+'px'}
let last='';
function word(w,n){const x=el(`.lane.${w} .tx`);if(!x)return;const s=document.createElement('span');s.className='w';s.textContent=SAY[w][n];x.append(s,' ');glide(w)}
function talk(w){if(w)last=w;const swap=V==='h'&&w==='dj'&&who==='you';who=w;const s=el('.wb');if(!s)return;app.classList.toggle('talk',!!w);if(w){s.classList.toggle('you',w==='you');s.classList.toggle('dj',w==='dj')}el('[data-k=mic]')?.classList.toggle('on',w==='you');el('[data-k=dj]').classList.toggle('say',w==='dj');place()}
function clear(){$$('.tx',app).forEach((x)=>{x.textContent='';x.style.transform=''})}
const wait=(f,ms)=>{clearTimeout(t);t=setTimeout(f,ms*slow)};
function run(){clearTimeout(t);clear();talk('you');let n=0;const step=()=>{if(n<SAY[who].length){word(who,n++);wait(step,250)}else if(who==='you')wait(()=>{n=0;talk('dj');wait(step,320)},650);else wait(()=>{talk('');wait(run,4200)},1700)};wait(step,520)}
function draw0(){const up=`<button class="up" aria-label="Up next: Paper Boats">${cv(3)}<span class="t"><b>Paper Boats</b><small>Mira Vale</small></span><i>${ico('queue',22)}</i></button>`;
const words=`<div class="wb you ${own?'own':''}" aria-live="polite" ${own&&!ph?'data-act="talk"':''}><span class="ico"><span class="im">${ico('mic',24)}</span><span class="id">${ico('dj',24)}</span></span><span class="lanes">${lane('you')}${lane('dj')}</span></div>`;
const D=k('dj','DJ','dj','data-k="dj" data-act="talk"'),M=k('mic','Talk to the DJ','mi','data-k="mic" data-act="talk"'),H=k('heart','Like','he');
const mid=`<div class="grp m">${k('shuffle','Shuffle','s')+k('prev','Previous','p')+k('pause','Pause','big')+k('next','Next','p')+k('repeat','Repeat','s')}</div>`;
const hero=`<div class="hero">${cv(5)}<div class="nm"><div><h1>Night Bus</h1><p class="dim">Echo Harbour</p></div>${ph?`<span class="two">${right4?M:''}${H}</span>`:''}</div></div>`;
const vol=`<div class="vw"><button class="k vol" aria-label="Volume">${ico('volume',22)}<span class="vb"><i></i></span></button><div class="pop"><div class="tr"><i></i></div></div></div>`;
app.innerHTML=ph?`<div class="scene"><div class="top">${k('chevron-down','Close')}<span></span>${D+(right4?'':M)}</div>${hero}<div class="low">${words+mid+up}<div class="slots">${k('lyrics','Lyrics')+k('wave','Visualisers')+k('info','Info')+k('more','More')}</div></div></div>`
:`<div class="scene v${V}">${hero}<div class="low still"><div class="grp l">${k('more','More')+k('devices','Devices')+D+(right4?'':M)+up}</div>${mid}<div class="grp r">${V==='d'?k('mic','Talk to the DJ','mi md','data-k="mic" data-act="talk"'):''}<div class="tiles">${H+k('eq','Equaliser')+vol}</div></div>${words}</div></div>`;
app.classList.toggle('flat',!up1);app.style.setProperty('--sl',slow);app.classList.remove('talk');who='';place();void app.offsetWidth;el('.low').classList.remove('still');const ro=new ResizeObserver(()=>{glide('you');glide('dj')});$$('.gl',app).forEach((g)=>ro.observe(g));
const tr=el('.tr');if(tr){const set=(e)=>{const r=tr.getBoundingClientRect(),v=Math.max(0,Math.min(1,(r.bottom-e.clientY)/r.height));app.style.setProperty('--v',v*100+'%')},pop=el('.pop');pop.onpointerdown=(e)=>{pop.setPointerCapture(e.pointerId);set(e)};pop.onpointermove=(e)=>{if(e.buttons)set(e)}}
clearTimeout(t);if(!calm)wait(run,2600)}
addEventListener('resize',place);
start(draw0,(b)=>{const a=b.dataset.act,off=()=>$$('[data-act=rest]').forEach((x)=>x.classList.remove('on'));if(a==='talk'){calm=false;off();run()}if(a==='rest'){calm=true;b.classList.add('on');clearTimeout(t);clear();talk('')}if(a==='vol'){up1=!up1;b.classList.toggle('on',up1);app.classList.toggle('flat',!up1);place()}if(a==='slow'){slow=slow===1?3:1;b.classList.toggle('on',slow>1);app.style.setProperty('--sl',slow);if(!calm)run()}});
// a fixed moment, for pictures
window.HOLD=(w,n)=>{clearTimeout(t);clear();talk(w);if(w==='dj')SAY.you.forEach((_,i)=>word('you',i));for(let i=0;i<n;i++)word(w,i)};
