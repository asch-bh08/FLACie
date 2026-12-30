const nm=['Late night drive','Old favourites','Sunday slow','Road trip','Run faster','Kitchen','Rainy day','New finds','Deep focus'],more=['Glass Hearts','Low Tide','Window Seat','Rust and Rain','Laser Lights','Top Deck','Slow Harbour','Orbit Two','Paper Planes Home','Skeletons','Velvet','Tin Roof','Long Way Round'],len=(i)=>`${2+i%4}:${String(11+i*13%48).padStart(2,'0')}`;
const song=(k)=>{const a=AL[k%12];return{c:k%12,n:k%2?a[0]:more[(k*5)%13],by:a[1],t:len(k)}};
const SETS={
 Playlists:nm.map((n,i)=>({c:(i*5+2)%12,n,sub:`Playlist · ${18+i} songs`,songs:Array.from({length:18+i},(_,k)=>song(k+i*3))})),
 'Quick picks':['For this evening','On repeat','Not heard lately','Liked this month','Because of Echo Harbour'].map((n,i)=>({c:(i*3+1)%12,n,sub:'Quick picks · 20 songs',songs:Array.from({length:20},(_,k)=>song(k*2+i*5+1))})),
 Radio:['Dance','Rock','Jazz and soul','Nineties','Talk'].map((n,i)=>({c:(i*4+3)%12,n,sub:'Radio · 14 stations',songs:Array.from({length:14},(_,k)=>({c:(k*3+i)%12,n:['Big Room','City One','Rap Yard','Night Drive','Harbour Jazz','Rock Dock','Sunday Soul'][(k+i)%7]+(k>6?' 2':''),by:'On air: '+song(k+i).n,t:''}))}))};
let tab='Playlists',cur=0,open=false,run=true,at={tab:'Playlists',cur:0,i:0};const L=()=>SETS[tab],mod=(i,n)=>((i%n)+n)%n,now=()=>SETS[at.tab][at.cur].songs[at.i];
const few=()=>ph?(V==='a'||V==='e'?5:4):(V==='e'?6:V==='d'?7:6);
const seg=()=>`<div class="seg">${Object.keys(SETS).map((k)=>`<button data-tab="${k}" class="${k===tab?'on':''}">${k}</button>`).join('')}</div>`;
const rows=(all)=>`<div class="rows">${L()[cur].songs.slice(0,all?99:few()).map((s,i)=>{const p=at.tab===tab&&at.cur===cur&&at.i===i;return`<button data-song="${i}" class="${p?'play':''}">${cv(s.c,46)}<span class="t"><b>${s.n}</b><small>${s.by}</small></span><time>${s.t}</time></button>`}).join('')}</div>`;
const lh=(btn=1)=>{const x=L()[cur];return`<div class="lh"><span><h2>${x.n.replace(/(\S+)$/,'<em>$1</em>')}</h2><small>${x.sub}</small></span>${btn?`<button class="txt all" data-act="all" aria-expanded="${open}">${open?'Show less':'Show all '+x.songs.length}</button>`:''}</div>`};
const acts=()=>`<div class="acts"><button class="sq" aria-label="Shuffle">${I.shuf}</button><button class="go" data-act="playit">${I.play}Play ${tab==='Radio'?'':'it'}</button><button class="sq" aria-label="Like">${I.heart}</button></div>`;
const mid=()=>`<section class="mid">${seg()}<div class="stage"></div>${V==='e'&&!ph?'':acts()}</section>`;
const picks=()=>`<section class="picks"><h2>Random <em>picks</em></h2><div class="gr">${[4,7,9,10].map((i)=>`<div>${cv(i)}<b>${AL[i][0]}</b><small>${AL[i][1]}</small></div>`).join('')}</div></section>`;
const mix=()=>`<section class="mix"><h2>Mixes for <em>you</em></h2><div class="hs">${AL.map((a,i)=>`<div>${cv((i*7+1)%12)}<b>Mix ${i+1}</b><small>${a[1]} and similar</small></div>`).join('')}</div></section>`;
const VIEW={
 a:()=>`<div class="t3">${picks()}${mid()}<section class="lst">${lh()}${rows(open)}</section></div>${mix()}`,
 b:()=>`<div class="t3">${picks()}${mid()}<section class="lst">${lh(0)}<div class="lbox">${rows(1)}</div></section></div>${mix()}`,
 c:()=>open?`<div class="headc">${seg()}<div class="strip">${L().map((x,i)=>`<button data-pick="${i}" class="${i===cur?'now':''}" aria-label="${x.n}">${cv(x.c,74)}</button>`).join('')}</div></div><section class="lst">${lh()}${rows(1)}</section>${mix()}`:`<div class="t3">${picks()}${mid()}<section class="lst">${lh()}${rows()}</section></div>${mix()}`,
 d:()=>`<div class="t2">${mid()}<section class="lst">${lh()}${rows(open)}</section></div>${mix()}`,
 e:()=>`${mid()}<section class="lst">${lh()}${rows(open)}</section>${mix()}`};
// where each cover stands: a half circle over the middle one; D's lies on its side; E's is a wide low one
let small=false;
function lay(){const st=$('.stage');if(!st)return;const w=st.clientWidth,l=L(),n=l.length,flat=V==='e'||(V==='a'&&ph&&small),side=V==='d'&&!ph;let h,put;
 if(flat){const s=ph?58:104,b=ph?84:150;h=b+(V==='e'?28:12);put=(o)=>{const d=Math.abs(o),z=o?s*Math.pow(.93,d):b,k=ph?2:4;return[w/2+o*(s+(ph?8:16))+Math.sign(o)*(b-s)/2-z/2,(V==='e'?4*d*(ph?1:2.4):0)+(b-z)/2+4,z,d<=k,9-d]}}
 else if(side){h=Math.min(w*.72,innerHeight*.5);const b=Math.min(h-10,w*.66),s=h*.24;put=(o)=>{if(!o)return[4,(h-b)/2,b,1,9];const a=o/2.2;return[b+14+(w-b-s-20)*Math.sqrt(Math.max(0,1-a*a*.8)),h/2+(o>0?o-.5:o+.5)*(s+8)-s/2,s,Math.abs(o)<=2,3]}}
 else{const b=Math.min(w*.5,innerHeight*(ph?.2:.27)),s=b*.44;h=b+s+20;put=(o)=>{if(!o)return[w/2-b/2,h-b-4,b,1,9];const a=((o>0?o-.5:o+.5)/1.75)*Math.PI/2,rx=Math.min(w/2-s/2-3,b/2+s*.8);return[w/2+Math.sin(a)*rx-s/2,h-b/2-Math.cos(a)*(b/2+s*.62)-s/2-(Math.abs(o)>1?0:0),s,Math.abs(o)<=2,3]}}
 st.style.height=h+'px';if(st.childElementCount!==n||st.dataset.t!==tab){st.dataset.t=tab;st.innerHTML=l.map((x,i)=>`<button class="it" data-pick="${i}" aria-label="${x.n}">${cv(x.c)}</button>`).join('')}
 [...st.children].forEach((e,i)=>{let o=mod(i-cur,n);if(o>n/2)o-=n;const[x,y,s,vis,z]=put(o);e.style.cssText=`width:${s}px;transform:translate(${x}px,${y}px);opacity:${vis?1:0};pointer-events:${vis?'auto':'none'};z-index:${z}`;e.classList.toggle('now',!o)})}
const paint=()=>{const box=$('.lbox')?.scrollTop??0,p=now();app.innerHTML=shell(`<div class="home v${V} ${open?'open':''} ${small?'small':''}">${VIEW[V]()}</div>`,'Home',`${cv(p.c,46)}<span class="t"><b>${p.n}</b><small>${p.by}</small></span><button class="sq p" data-act="run" aria-label="${run?'Pause':'Play'}">${run?I.pause:I.play}</button>`);if($('.lbox'))$('.lbox').scrollTop=box;lay();
 $('main').onscroll=()=>{const s=ph&&V==='a'&&(small?$('main').scrollTop>4:$('main').scrollTop>90);if(s!==small&&V==='a'){small=s;$('.home').classList.toggle('small',s);lay()}}};
const pick=(i)=>{cur=mod(i,L().length);draw()};
start(paint,(b,a)=>{const d=b.dataset;if(d.tab){tab=d.tab;cur=0;open=false}else if(d.pick)cur=+d.pick;else if(d.song){at={tab,cur,i:+d.song};run=true}else if(a==='all')open=!open;else if(a==='playit'){at={tab,cur,i:0};run=true}else if(a==='run')run=!run;else return;draw()});
let x0=null;document.addEventListener('pointerdown',(e)=>x0=e.target.closest('.stage')?e.clientX:null);document.addEventListener('pointerup',(e)=>{if(x0!==null&&Math.abs(e.clientX-x0)>40)pick(cur+(e.clientX<x0?1:-1));x0=null});
document.addEventListener('keydown',(e)=>{const k={ArrowRight:1,ArrowLeft:-1}[e.key];if(k)pick(cur+k)});
