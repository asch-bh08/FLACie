Object.assign(I,{});const dj=sv('<path d="M4 15v-3a8 8 0 0116 0v3"/><rect x="3" y="14" width="4" height="6" rx="1.500"/><rect x="17" y="14" width="4" height="6" rx="1.500"/>'),mic=sv('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>'),X={heart:sv('<path d="M12 20s-7-4.500-7-10a4 4 0 017-2.500A4 4 0 0119 10c0 5.500-7 10-7 10z"/>'),eq:sv('<path d="M6 4v16M12 4v16M18 4v16M4 9h4M10 15h4M16 8h4"/>'),vol:sv('<path d="M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 010 6"/>'),more:sv('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>'),dev:sv('<rect x="6" y="3" width="12" height="18" rx="2"/><circle cx="12" cy="14" r="3"/>'),shuf:sv('<path d="M4 7h4l8 10h4M4 17h4l8-10h4M18 5l2 2-2 2M18 15l2 2-2 2"/>'),prev:sv('<path d="M18 6l-9 6 9 6zM6 6v12" fill="currentColor"/>'),next:sv('<path d="M6 6l9 6-9 6zM18 6v12" fill="currentColor"/>'),pause:sv('<path d="M9 6v12M15 6v12" stroke-width="3.500"/>'),rep:sv('<path d="M5 11V9a3 3 0 013-3h11l-3-3M19 13v2a3 3 0 01-3 3H5l3 3"/>')};
const SAY={you:'play something slower by Mira Vale and keep it going'.split(' '),dj:"Good choice. Here is Paper Boats by Mira Vale, and after that I'll keep it slow for you.".split(' ')};
const k=(i,l,c='',a='')=>`<button class="k ${c}" aria-label="${l}" ${a}>${i}</button>`,bars='<span class="bars" aria-hidden="true">'+'<i></i>'.repeat(5)+'</span>';
const lane=(w)=>`<span class="lane ${w}"><span class="who">${w==='you'?'You':'DJ'}</span><span class="gl"><span class="tx"></span></span></span>`;
let calm=false,t,slow=1,on=false,who='';
const el=(q)=>$(q,app);
function glide(w){const g=el(`.lane.${w} .gl`),x=el(`.lane.${w} .tx`);if(!g)return;const d=Math.max(0,x.scrollWidth-g.clientWidth);x.style.transform=`translateX(${-d}px)`;g.classList.toggle('far',d>0)}
function word(w,n){const x=el(`.lane.${w} .tx`);if(!x)return;const s=document.createElement('span');s.className='w';s.textContent=SAY[w][n];x.append(s,' ');glide(w)}
// where the words and the six buttons stand: [x, y, width, height] in the right side, W wide. A phone's side grows upwards, so nothing covers the play buttons.
function spots(W,talk){const S=[],w6=(W-50)/6,row=(n,from,y,w,h,g=10,x0=0)=>{for(let i=0;i<n;i++)S[from+i]=[x0+i*(w+g),y,w,h]};let words=[0,0,W*.35,60],H=60;row(6,0,0,w6,60);if(!talk||ph)return{S,words,H};
if(V==='a'){const b=45,x=W-(3*b+20);for(let i=0;i<6;i++)S[i]=[x+(i%3)*(b+10),i<3?-20:35,b,b];words=[0,0,x-10,60]}
if(V==='b'){row(6,0,-66,w6,56);words=[0,0,W,60]}
if(V==='c'){const w=(W-20)/3;row(3,0,-66,w,56);row(3,3,70,w,56);words=[0,0,W,60]}
if(V==='d'){const w=(W-30)/4;row(4,0,-66,w,56);row(2,4,0,w6,60,10,W-2*w6-10);words=[0,0,W-2*w6-20,60]}
if(V==='e'){const b=40;row(6,0,10,b,40,6,W-6*b-30);words=[0,0,W-6*b-40,60]}
return{S,words,H}}
function place(){const g=el('.grp.r');if(!g)return;const p=spots(g.clientWidth,!!who),put=(e,[x,y,w,h])=>{e.style.cssText+=`;left:${x}px;top:${y}px;width:${w}px;height:${h}px`};g.style.height=p.H+'px';$$('.b',g).forEach((b,i)=>put(b,p.S[i]));const m=el('.grp.m'),free=!ph&&who?Math.max(0,Math.min(150,g.getBoundingClientRect().left-m.getBoundingClientRect().right-40)):0;p.words[0]-=free;p.words[2]+=free;if(!ph)put(el('.words'),p.words)}
function talk(w){who=w;const s=el('.words'),g=el('.grp.r');if(!s)return;g.classList.toggle('talk',!!w);s.classList.toggle('show',!!w);if(w){s.classList.toggle('you',w==='you');s.classList.toggle('dj',w==='dj')}el('[data-k=mic]').classList.toggle('on',w==='you');el('[data-k=dj]').classList.toggle('on',w==='dj');place()}
function clear(){$$('.tx',app).forEach((x)=>{x.textContent='';x.style.transform=''})}
const wait=(f,ms)=>{clearTimeout(t);t=setTimeout(f,ms*slow)};
function run(){clearTimeout(t);clear();on=true;talk('you');let n=0;const step=()=>{if(n<SAY[who].length){word(who,n++);wait(step,who==='you'?260:250)}else if(who==='you')wait(()=>{n=0;talk('dj');wait(step,320)},650);else wait(()=>{talk('');on=false;wait(run,3600)},1700)};wait(step,420)}
function draw0(){const up=`<div class="up">${cv(3)}<span class="t"><b>Paper Boats</b><small>Up next · Mira Vale</small></span></div>`,words=`<div class="words you" aria-live="polite"><div class="in"><span class="ico"><span class="im">${mic}</span><span class="id">${dj}</span></span>${bars}<span class="lanes">${lane('you')}${lane('dj')}</span></div></div>`;
const mid=`<div class="grp m">${k(X.shuf,'Shuffle','s')+k(X.prev,'Previous')+k(X.pause,'Pause','big')+k(X.next,'Next')+k(X.rep,'Repeat','s')}</div>`,add=sv('<path d="M4 7h10M4 12h10M4 17h6M17 13v8M13 17h8"/>');
const six=[[X.heart,'Like'],...(ph?[[X.dev,'Devices'],[X.eq,'Sound'],[X.more,'More']]:[[add,'Add to a playlist'],[X.eq,'Sound'],[X.vol,'Volume']]),[dj,'DJ','data-k="dj" data-act="talk"'],[mic,'Talk to the DJ','data-k="mic" data-act="talk"']];
const right=(ph?'':words)+six.map(([i,l,a=''],n)=>k(i,l,'b b'+n,`style="--i:${n}" ${a}`)).join('');
app.innerHTML=`<div class="scene"><div class="hero">${cv(5)}<div><h1>Night Bus</h1><p class="dim">Echo Harbour</p></div></div><div class="low">${ph?words+mid+`<div class="grp l">${up}</div>`:`<div class="grp l">${k(X.more,'More')+k(X.dev,'Devices')+up}</div>`+mid}<div class="grp r v${V} still">${right}</div></div></div>`;app.style.setProperty('--sl',slow);place();void app.offsetWidth;el('.grp.r').classList.remove('still');const ro=new ResizeObserver(()=>{glide('you');glide('dj')});$$('.gl',app).forEach((g)=>ro.observe(g));if(!calm)wait(run,2200)}
addEventListener('resize',place);
start(draw0,(b)=>{const a=b.dataset.act;if(a==='talk'){calm=false;$$('[data-act=rest]').forEach((x)=>x.classList.remove('on'));run()}if(a==='rest'){calm=true;b.classList.add('on');clearTimeout(t);clear();talk('')}if(a==='slow'){slow=slow===1?3:1;b.classList.toggle('on',slow>1);app.style.setProperty('--sl',slow);if(!calm)run()}});
// a fixed moment, for pictures
window.HOLD=(w,n)=>{clearTimeout(t);clear();talk(w);if(w==='dj')SAY.you.forEach((_,i)=>word('you',i));for(let i=0;i<n;i++)word(w,i)};
