// The song menu of today (SongMenu.razor on the web, Kit.kt's Sheet on the phone) and one small change to it per letter (window.V)
const V=window.V,LONG={title:'Harbour Lights',artist:'The Paper Lantern Society',album:'Evening Coast: The Complete Harbour Sessions'},SHORT={title:'Harbour Lights',artist:'Mira Vale',album:'Paper Boats'};
const SONGS=[null,['Slow Ferry','Delta Hum','4:12',1],['Ridge Line','Ena Brook Trio','3:08',2],['Night Bus Home','Echo Harbour','5:21',5],['Soft Wires','Unit Four','2:57',6],['Undergrowth','Fernhouse','3:44',9],['Red Petal','Aurora Vale','4:03',4],['Arches','Kade 7','3:31',7],['Orange Grove','Citrus Club','2:49',11],['Low Tide','Delta Hum','3:36',8],['Ninth Window','Unit Four','4:40',3]];
const st={now:false,long:true,mine:true},F=[...document.querySelectorAll('.fr')].map((el)=>({el,ph:el.classList.contains('ph'),liked:false,stars:0,step:'',shut:false}));
// (the Hub's small preview, 1100 by 757: its labels are big, so one, beside a narrower web page)
const hub=innerWidth===1100&&innerHeight===757;let at=null;const diff=(words)=>st.now||hub&&at.ph?'':` data-diff="${words}"`;
function go(f,s){ // Like, Go to artist, Go to album and Share: the part the five differ in
  const like=`<button class="r ${f.liked?'lit':''}" data-a="like">${I[f.liked?'heart-fill':'heart']}<span>${f.liked?'Liked':'Like'}</span></button>`,share=`<button class="r" data-a="share">${I.share}<span>Share</span></button>`;
  const two=[['artist','artists',s.artist],['album','albums',s.album]],row=(k,i,inner)=>`<button class="r go" data-a="${k}">${I[i]}${inner}</button>`;
  if(st.now)return like+two.map(([k,i,n])=>row(k,i,`<span>Go to ${k}</span>${f.ph?'':`<span class="v">${n}</span>`}`)).join('')+share;
  if(V==='A')return like+`<div${diff('Name under the words')}>`+two.map(([k,i,n])=>row(k,i,`<span>Go to ${k}<small>${n}</small></span>`)).join('')+'</div>'+share;
  if(V==='B')return like+`<div${diff('Two straight columns')}>`+two.map(([k,i,n])=>row(k,i,`<span class="w">Go to ${k}</span><span class="n">${n}</span>`)).join('')+'</div>'+share;
  if(V==='C')return `<div class="cards"${diff('Two cards side by side')}>`+two.map(([k,i,n])=>`<button class="card" data-a="${k}"><b>${I[i]}Go to ${k}</b><small>${n}</small></button>`).join('')+'</div>'+like+share;
  if(V==='D')return like+`<div class="pics"${diff('Pictures, name first')}>`+two.map(([k,,n])=>`<button class="r" data-a="${k}"><i class="cv ${k==='artist'?'face':''}" style='background-image:${k==='artist'?P[0]:C[0]}'></i><span>${n}<small>Go to ${k}</small></span></button>`).join('')+'</div>'+share;
  const cell=(a,i,w,lit)=>`<button class="cell ${lit?'lit':''}" data-a="${a}">${I[i]}<span>${w}</span></button>`;
  return `<div class="four"${diff('Two by two, no names')}>`+cell('like',f.liked?'heart-fill':'heart',f.liked?'Liked':'Like',f.liked)+cell('share','share','Share')+cell('artist','artists','Go to artist')+cell('album','albums','Go to album')+'</div>';
}
function root(f,s){
  const b=(i,w,more='')=>`<button data-a="${w}" ${more}>${i}<span>${w}</span></button>`;
  return `<div class="p root"><div class="tiles"><button class="tile" data-a="next">${I.next}<span>Play next</span></button><button class="tile" data-a="queue">${I.queue}<span>Add to queue</span></button><button class="tile ${f.step==='pl'?'open':''}" data-a="pl">${I.plus}<span>Add to playlist</span></button></div>${go(f,s)}`
  +(st.mine?`<div class="bar">${b(TOP,'To top','disabled')}${b(I['chevron-up'],'Up','disabled')}${b(I['chevron-down'],'Down')}${b(I.x,'Remove','class="no"')}</div>`:'')
  +`<button class="r last ${f.step==='more'?'open':''}" data-a="more">${I.more}<span>More for this song<small>Save, radio, rate, the DJ, info</small></span>${ch}</button></div>`;
}
const ch=I['chevron-right'].replace('<svg','<svg class="ch"');
function step(f){
  const r=(i,w,c)=>`<button class="r" data-a="${w}">${I[i]}<span>${w}</span>${c?ch:''}</button>`,name=f.step==='pl'?'Add to playlist':'More for this song';
  const rows=f.step==='pl'?['Sunday slow','Kitchen','Long drive'].map((w)=>r('plus',w)).join(''):r('radio','Start a radio from this')+r('download',f.ph?'Save offline':'Save the file',f.ph)+r('sliders','Make a version')+`<div class="r rate">${I.star}<span>Rate</span><span class="stars">${[1,2,3,4,5].map((n)=>`<button class="${n<=f.stars?'f':''}" data-s="${n}" aria-label="${n} star${n>1?'s':''}">${I[n<=f.stars?'star-fill':'star']}</button>`).join('')}</span></div>`+r('dj','The DJ and this song',1)+r('x','Not for me',1)+r('info','Song info',1)+r('search','Fix the match',1);
  return `<div class="p step ${f.was===f.step?"":"fresh"}"><button class="hd" data-a="back" aria-label="Back">${I.back}${name}</button>${rows}</div>`;
}
function paint(f){
  at=f;const s=st.long?LONG:SHORT,slim=!f.ph&&(hub||innerWidth<1100),one=f.ph||slim;
  f.el.className=`fr ${f.ph?'ph':'pc'} ${st.now?'':V} ${slim?'slim':''} ${f.shut?'shut':''}`;
  f.el.querySelector('.list').innerHTML=`<h2>Harbour evenings</h2>`+SONGS.map((x,i)=>{const [t,a,d,c]=x??[s.title,s.artist,'3:55',0];return `<div class="tr ${i?'':'it'}"><i class="cv" style='background-image:${C[c]}'></i><span><b>${t}</b><small>${a}</small></span>${f.ph?'':`<em>${d}</em>`}<button ${i?'tabindex="-1"':''} data-a="dots" aria-label="More for ${t}">${I.more}</button></div>`}).join('');
  f.el.querySelector('.menu').innerHTML=(one&&f.step?'':root(f,s))+(f.step?step(f):'');f.was=f.step;
}
const say=(f,w)=>{const t=f.el.querySelector('.toast');t.textContent=w;t.classList.add('go');clearTimeout(f.t);f.t=setTimeout(()=>t.classList.remove('go'),1500)};
for(const f of F)f.el.onclick=(e)=>{
  const s=st.long?LONG:SHORT,b=e.target.closest('button'),a=b?.dataset.a,n=+b?.dataset.s;
  if(e.target.closest('.scrim')){f.shut=true;f.step=''}else if(!b)return;
  else if(n)f.stars=f.stars===n?0:n;
  else if(a==='dots'){if(b.closest('.it'))f.shut=!f.shut;f.step=''}
  else if(a==='like'){f.liked=!f.liked;say(f,f.liked?'Added to liked songs':'Removed from liked songs')}
  else if(a==='more'||a==='pl')f.step=f.step===a?'':a;
  else if(a==='back')f.step='';
  else say(f,({next:`“${s.title}” plays next`,queue:`Added “${s.title}” to the queue`,artist:`Opens ${s.artist}`,album:`Opens ${s.album}`})[a]??b.textContent);
  if(a==='like'||n||['dots','more','pl','back'].includes(a)||e.target.closest('.scrim'))paint(f);
};
function fit(){
  const w=document.documentElement.clientWidth,wide=w>=1100,z=wide?Math.min(1,(innerHeight-104)/844,(w-46-232)/1050):Math.min(1,(w-2)/390);
  if(hub)document.querySelector('#show').style.paddingLeft='290px';document.querySelector('#show').style.flexWrap=wide?'nowrap':'wrap';document.querySelector('#show').style.justifyContent=wide?'flex-start':'center';
  for(const f of F){paint(f);const b=f.el.parentElement;f.el.style.transform=z===1?'':`scale(${z})`;b.style.width=f.el.offsetWidth*z+'px';b.style.height=844*z+'px'}
}
document.querySelector('#tools').onclick=(e)=>{const b=e.target.closest('button');if(!b)return;st[b.dataset.k]=b.dataset.v==='1';for(const x of b.parentElement.children){x.classList.toggle('on',x===b);x.setAttribute('aria-pressed',x===b)}fit()};
addEventListener('resize',fit);fit();
