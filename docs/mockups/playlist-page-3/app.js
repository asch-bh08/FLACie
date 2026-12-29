const sh2=sv('<path d="M12 15V4M8 8l4-4 4 4M6 12v8h12v-8"/>'),back=sv('<path d="M15 5l-7 7 7 7"/>'),plus=sv('<path d="M12 5v14M5 12h14"/>');
const WA=['Harbour','Copper','Paper','Slow','Northern','Glass','Amber','Quiet','Velvet','Tin','Winter','Saffron'],WB=['Lights','Orchard','Signal','Tide','Postcard','Engine','Meadow','Lantern','Static','River','Window','Echo'];
const WHO=['Lone Tagless','Delta Hum','Ena Brook Trio','Mira Vale','Aurora Fields','Echo Harbour','Soft Wires','The Lanterns','Unit Four','Fernhouse','Kade Seven','Citrus Club'];
const song=(i)=>({t:i===0?'Evening Coast':i===3?'The Night the Ferry Waited for Us (Reprise)':`${WA[(i*5+1)%12]} ${WB[(i*7+2)%12]}`,a:WHO[(i*5)%12],c:(i*5+3)%12,len:`${2+i%4}:${String((i*17+8)%60).padStart(2,'0')}`});
const N={short:4,normal:14,long:86},MIN={short:'15 min',normal:'52 min',long:'5 h 24 min'};
const S={four:true,len:'normal',long:false,now:-1,on:false,sh:false,like:new Set([1,6]),menu:false,open:false,dj:0,said:'',order:null};
const list=()=>{let l=Array.from({length:N[S.len]},(_,i)=>i);if(S.sh)l.sort((a,b)=>(a*37+11)%97-(b*37+11)%97);return l};
const name=()=>S.long?'Songs for the long way home when the last ferry is cancelled':S.len==='long'?'Everything for the road':S.len==='short'?'Rain day':'Late night drive';
const h1=(cls='')=>{const n=name(),i=n.lastIndexOf(' ');return `<h1 class="${n.length>30?'xl':n.length>18?'l':''} ${cls}">${n.slice(0,i)} <em>${n.slice(i+1)}</em></h1>`};
const tx=(k)=>{const s=song(k);return S.long&&k%3===1?{...s,t:s.t+' and the Long Way Round the Estuary',a:s.a+' with the Northern Chamber Players'}:s};
const facts=()=>`${N[S.len]} songs · ${MIN[S.len]}`;
const art=(z,cls='')=>`<i class="art ${cls}" style="--s:${typeof z==='number'?z+'px':z}">${S.four?[0,5,1,3].map((c)=>`<i style='background-image:${C[c]}'></i>`).join(''):`<i class="one" style='background-image:${C[9]}'></i>`}</i>`;
const ic=()=>S.on?I.pause:I.play;
const cover=(z,cls='')=>`<button class="cvp ${cls}" data-act="play" aria-label="${S.on?'Pause':'Play'} ${name()}">${art(z)}<span class="disc">${ic()}</span></button>`;
const play=(cls='')=>`<button class="disc ${cls}" data-act="play" aria-label="${S.on?'Pause':'Play'}">${ic()}</button>`;
const shuf=()=>`<button class="q ${S.sh?'on':''}" data-act="sh" aria-label="Shuffle" aria-pressed="${S.sh}">${I.shuf}</button>`,share=()=>`<button class="q" data-act="share" aria-label="Share">${sh2}</button>`,more=()=>`<button class="q" data-act="more" aria-label="More">${I.more}</button>`;
const trio=()=>`<div class="trio">${shuf()}${share()}${more()}</div>`;
const ALB=['Tide Tables','Copper & Salt','Letters Home','After the Ferry','Low Season','Tide Tables','Glasshouse','Letters Home'];
const row=(k,i,o={})=>{const s=tx(k),on=k===S.now;return `<div class="rw ${on?'now':''}" data-i="${k}">${o.num?`<span class="no">${on&&S.on?eq:i+1}</span>`:`<span class="thumb">${cv(s.c,46)}${on&&S.on?eq:''}</span>`}<span class="t"><b>${s.t}</b><small>${s.a}</small></span>${V==='k'&&!ph?`<span class="alb">${ALB[i%ALB.length]}</span>`:''}<time>${s.len}</time><button class="q h ${S.like.has(k)?'liked':''}" data-act="heart" data-k="${k}" aria-label="Like">${I.heart}</button><button class="q m" data-act="song" data-k="${k}" aria-label="More for ${s.t}">${I.more}</button></div>`};
const eq='<span class="eq"><i></i><i></i><i></i></span>';
const recs=(o)=>`<h2 class="recs">Recommended songs</h2>${[91,93,95].map((k)=>{const s=song(k);return `<div class="rw">${o.num?'<span class="no">+</span>':`<span class="thumb">${cv(s.c,46)}</span>`}<span class="t"><b>${s.t}</b><small>${s.a}</small></span><button class="q" data-act="add" aria-label="Add">${plus}</button></div>`}).join('')}`;
const songs=(o={})=>`<div class="ls ${o.num?'nums':''}">${list().map((k,i)=>row(k,i,o)).join('')}${recs(o)}</div>`;
const barS=()=>{const s=S.now<0?{t:'Ridge Line',a:'Ena Brook Trio',c:2}:tx(S.now);return `${cv(s.c,46)}<span class="t"><b>${s.t}</b><small>${s.a}</small></span><button class="sq p" data-act="bar" aria-label="Play or pause">${S.now<0||S.on?I.pause:I.play}</button>`};
const bk=`<button class="sq back" data-act="back" aria-label="Back">${back}</button>`;
/* each version: main = what scrolls, top = the phone's top bar, over = what lies over the page */
const VIEW={
 a:()=>({top:ph?`<div class="a-top">${bk}<div class="txt">${h1()}<p>${facts()}</p></div>${cover(48,'mini')}${more()}</div>`:null,
   main:ph?songs():`<div class="a-top stick">${cover(84,'mini')}<div class="txt">${h1()}<p>${facts()}</p></div>${trio()}</div>${songs()}`}),
 b:()=>({top:ph?bk:null,main:`<div class="space"></div>${songs()}`,over:`<div class="fold">${cover(100)}<div class="nm">${h1()}<p>${facts()}</p></div>${trio()}</div>`}),
 j:()=>({top:ph?bk:null,main:`<div class="space"></div>${songs()}`,over:`<div class="fold big">${cover(100)}<div class="nm">${h1()}<p>${facts()}</p></div>${trio()}</div>`}),
 k:()=>({top:ph?'':null,main:`<div class="space"></div>${songs()}`,over:`<div class="fold big bgf"><div class="bgc">${art(100)}</div>${ph?bk:''}<div class="nm">${h1()}<p>${facts()}</p></div><button class="disc kp" data-act="play" aria-label="Play">${ic()}</button>${trio()}</div>`}),
 c:()=>({top:null,main:`<div class="c-row rw">${cover(ph?46:56,'mini')}<span class="t">${h1()}<small>${facts()}</small></span>${trio()}</div>${songs()}`}),
 d:()=>({top:ph?`${bk}<div class="txt">${h1()}<p>${facts()}</p></div>`:null,main:`${ph?'':`<div class="d-title">${h1()}<p>${facts()}</p></div>`}${songs()}`,over:`<div class="dock"><button class="cvb" data-act="big" aria-label="Show the cover">${art(52)}</button>${play('pill')}${trio()}</div>${S.open?`<button class="scrim" data-act="big" aria-label="Close"></button><div class="peek">${art('100%')}${h1()}<p>${facts()}</p></div>`:''}`}),
 e:()=>({top:ph?`${bk}<span class="grow"></span><span class="me">T</span>`:null,main:`<div class="pull ${S.open?'open':''}"><div class="head"><button class="cvb" data-act="big" aria-expanded="${S.open}" aria-label="Show the cover">${art('var(--z)')}</button><button class="txt" data-act="big">${h1()}<p>${facts()}</p></button>${play()}</div><div class="extra"><div>${trio()}</div></div><button class="grip" data-act="big" aria-label="${S.open?'Close':'Open'} the cover"><i></i></button></div>${songs()}`}),
 f:()=>({top:null,main:`<div class="f-top">${h1()}<p>${facts()}</p><div class="f-bar"><button class="wide" data-act="play">${art(56)}<span>${ic()}${S.on?'Pause':'Play'}</span></button>${trio()}</div></div>${songs()}`}),
 g:()=>({top:ph?`${bk}<div class="txt">${h1()}<p>${facts()}</p></div>${trio()}`:null,main:`${ph?'':`<div class="g-line"><div class="txt">${h1()}<p>${facts()}</p></div>${trio()}</div>`}<div class="strip" aria-label="Jump to a song">${cover(ph?68:104,'first')}${list().map((k)=>`<button data-act="jump" data-k="${k}" class="${k===S.now?'now':''}" aria-label="${tx(k).t}">${cv(tx(k).c,ph?68:104)}</button>`).join('')}</div>${songs()}`}),
 h:()=>({top:ph?`${bk}<div class="txt">${h1()}<p>${facts()}</p></div>`:null,main:`<div class="h-grid"><div class="col">${cover(ph?'var(--cw)':300,'mini')}${ph?'':`${h1()}<p>${facts()}</p>`}${trio()}</div>${songs({num:ph})}</div>`}),
 i:()=>({top:null,main:`<div class="i-top"><div class="nm">${h1()}<p>${facts()}</p></div><div class="tiles">${art('100%','tile')}<button class="tile main" data-act="play" aria-label="${S.on?'Pause':'Play'}">${ic()}</button><button class="tile ${S.sh?'on':''}" data-act="sh" aria-label="Shuffle">${I.shuf}</button><button class="tile" data-act="share" aria-label="Share">${sh2}</button><button class="tile" data-act="more" aria-label="More">${I.more}</button></div></div>${songs()}`})};
const DJ=['Auto','On','Off'];
const menu=()=>S.menu?`<button class="scrim" data-act="more" aria-label="Close the menu"></button><div class="menu" role="menu">${[...(V==='a'&&ph?[['Shuffle','sh']]:[]),['DJ: '+DJ[S.dj],'dj'],['Edit'],['Share','share'],['Start a radio'],['Play next'],['Add to queue'],['Add to playlist'],['Save whole playlist'],['-'],['Rename'],['Remove duplicates'],['Delete playlist']].map(([w,a])=>w==='-'?'<hr>':`<button role="menuitem" data-act="${a||'said'}" data-w="${w}">${w}</button>`).join('')}</div>`:'';
const fold=()=>{const f=$('.fold'),m=$('main');if(!f||!m)return;const w=app.clientWidth,H=ph?(w<=340?150:166):236,low=ph?0:76,top=ph?62:62,end=ph?62:76,k=Math.min(1,Math.max(0,m.scrollTop/(ph?H:H-low))),L=(a,b)=>a+(b-a)*k;
 const c=$('.fold .cvp'),n=$('.fold .nm'),t=$('.fold .trio'),z0=ph?(w<=340?100:128):192,z1=ph?44:52,x0=ph?16:234,x1=ph?64:218,y0=ph?top+6:top+16,y1=ph?9:top+12;
 const cz=L(z0,z1),cx=L(x0,x1),cy=L(y0,y1);c.style.cssText=`left:${cx}px;top:${cy}px;--s:${cz}px`;$('.art',c).style.setProperty('--s',cz+'px');
 const nx=L(x0+z0+18,x1+z1+10),right=ph?L(12,100):L(34,200);n.style.cssText=`left:${nx}px;width:${w-nx-right}px;top:${L(y0+(ph?4:36),ph?5:y1-2)}px;height:${L(ph?80:96,52)}px;--fs:${L(ph?(w<=340?24:28):52,ph?17:24)}px`;$('p',n).style.opacity=Math.max(0,1-k*3);
 t.style.cssText=ph?`left:${L(x0+z0+8,w-100)}px;top:${L(y0+z0-46,9)}px`:`left:${L(x0+z0+8,w-190)}px;top:${L(y0+136,y1+2)}px`;$$('button',t).forEach((b,i)=>{if(ph&&i<2){b.style.opacity=1-k;b.style.width=44*(1-k)+'px';b.style.minWidth='0';b.style.overflow='hidden';b.style.visibility=k>.95?'hidden':''}});
 f.style.setProperty('--fh',(ph?top+L(H,0):top+L(H,end))+'px');f.classList.toggle('done',k>.98);$('.space').style.height=(ph?H:H)+'px'};
// J and K: B's motion with more cover. J = the big cover as it is now, K = the cover behind the whole top.
const big=()=>{const f=$('.fold'),m=$('main');if(!f||!m)return;const w=app.clientWidth,s=w<=340,K=V==='k',x=ph?0:200,W=w-x,top=62,end=ph?0:76,z=ph?(s?196:248):300,H=K?(ph?(s?210:258):320):(ph?z+92:z+40),k=Math.min(1,Math.max(0,m.scrollTop/(H-end))),L=(a,b)=>a+(b-a)*k,all=top+L(H,end),n=$('.fold .nm'),t=$('.fold .trio');
 $('.space').style.height=H+'px';f.style.setProperty('--fh',all+'px');f.style.setProperty('--k',k);f.classList.toggle('done',k>.98);
 const put=(e,l,tp,wd,h)=>{e.style.left=l+'px';e.style.top=tp+'px';if(wd)e.style.width=wd+'px';if(h)e.style.height=h+'px'},bar=ph?9:top+12;
 let fs=ph?(s?24:29):60,nx,ny,nw,nh=ph?62:110,tx,ty;
 if(K){const y0=ph?0:top,bg=$('.bgc'),a=$('.art',bg);put(bg,x,y0,W,all-y0);const ah=ph?W:S.four?H+20:W;a.style.width=W+'px';a.style.height=ah+'px';a.style.top=(ah>all-y0?-(ah-(all-y0))*.4:0)+'px';if(!ph&&S.four)a.style.grid='1fr/repeat(4,1fr)';
  const h=$('h1',n),R=document.createRange();R.selectNodeContents(h);const one=R.getClientRects(),wide=Math.max(...[...one].map((r)=>r.right),0)-h.getBoundingClientRect().left,lines=h.offsetHeight>parseFloat(getComputedStyle(h).fontSize)*1.7,most=ph?w-60-108:W-240,
   end1=Math.min(most,lines&&ph?most:wide*(ph?17:24)/(parseFloat(n.style.getPropertyValue('--fs'))||fs)),afterName=(ph?60:x+34)+end1+12;   // Play stands right after the name in the bar
  const p=$('.kp'),pz=L(ph?56:64,ph?42:48);put(p,L(ph?w-16-56:x+34,Math.min(afterName,ph?w-104:w-140)),L(top+H-(ph?72:86),bar+(ph?1:2)),pz,pz);
  nx=L(ph?16:x+34,ph?60:x+34);ny=L(top+H-(ph?(s?142:138):210),ph?5:bar);nw=L(ph?w-32:W-68,ph?w-60-108:W-240);tx=L(ph?8:x+110,ph?w-56:w-76);ty=L(top+H-(ph?66:76),ph?9:bar+4)}
 else{const c=$('.fold .cvp'),cz=L(z,ph?44:52);put(c,L(ph?(w-z)/2:x+34,ph?60:x+18),L(top+(ph?2:16),bar));c.style.setProperty('--s',cz+'px');$('.art',c).style.setProperty('--s',cz+'px');
  nx=L(ph?16:x+34+z+34,ph?116:x+84);ny=L(ph?top+z+16:top+76,ph?5:bar);nw=L(ph?w-16-146:W-z-140,ph?w-116-58:W-320);tx=L(ph?w-140:x+34+z+26,ph?w-56:w-190);ty=L(ph?top+z+24:top+204,ph?9:bar+4)}
 let see=1;if(!K&&ph){const c=$('.fold .cvp'),up=k>.8;see=Math.min(1,Math.abs(k-.8)/.12);nx=up?116:16;nw=up?w-116-58:w-16-146;ny=up?5:c.offsetTop+c.offsetHeight+L(16,4);tx=up?w-56:w-140;ty=up?9:ny+8}
 put(n,nx,ny,nw,L(nh,52));n.style.opacity=t.style.opacity=see;n.style.setProperty('--fs',L(fs,ph?17:24)+'px');$('p',n).style.opacity=Math.max(0,1-k*3);put(t,tx,ty);
 if(ph&&!K)$$('button',t).forEach((b,i)=>{if(i<2)b.style.display=k>.8?'none':''});else if(K)$$('button',t).forEach((b,i)=>{if(i<2){b.style.opacity=1-k;b.style.width=44*(1-k)+'px';b.style.minWidth='0';b.style.padding='0';b.style.overflow='hidden';b.style.visibility=k>.95?'hidden':''}})};
const foldNow=()=>V==='b'?fold():V==='j'||V==='k'?big():0;
const paint=()=>{const sx=$('.strip')?.scrollLeft??0,v=VIEW[V]();app.style.setProperty('--ac',S.four?'#f2a07b':'#9fd67a');
 app.innerHTML=shell(`<div class="v${V} in">${v.main}</div>`,'Library',barS());
 if(ph&&v.top!==null&&v.top!==undefined)$('.top').innerHTML=v.top;else if(ph)$('.top').innerHTML=`${bk}<span class="grow"></span><span class="me">T</span>`;
 $('.shell').insertAdjacentHTML('beforeend',(v.over||'')+menu()+(S.said?`<div class="toast" role="status">${S.said}</div>`:''));
 if($('.strip'))$('.strip').scrollLeft=sx};
addEventListener('scroll',foldNow,true);
let tid;const say=(w)=>{S.said=w;clearTimeout(tid);tid=setTimeout(()=>{S.said='';$('.toast')?.remove()},1600)};
const act=(b,a)=>{const k=+(b.dataset.k??b.dataset.i);
 if(a==='play'){if(S.now<0)S.now=list()[0],S.on=true;else S.on=!S.on}
 else if(a==='bar')S.on=!S.on;
 else if(a==='sh'){S.menu=false;S.sh=!S.sh;if(S.sh){S.now=list()[0];S.on=true}say(S.sh?'Shuffle on':'Shuffle off')}
 else if(a==='share'){S.menu=false;say('Link copied')}
 else if(a==='more')S.menu=!S.menu;
 else if(a==='dj')S.dj=(S.dj+1)%3;
 else if(a==='said'){S.menu=false;say(b.dataset.w)}
 else if(a==='song')say('Song menu: '+tx(k).t);
 else if(a==='add')say('Added to '+name());
 else if(a==='back')say('Back to Library');
 else if(a==='heart')S.like.has(k)?S.like.delete(k):S.like.add(k);
 else if(a==='big'){S.open=!S.open;if(V==='e'){const p=$('.pull');p.classList.toggle('open',S.open);return setTimeout(()=>dispatchEvent(new Event('resize')),10)}}
 else if(a==='jump'){S.now=k;S.on=true;draw();const r=$(`.rw[data-i="${k}"]`),m=$('main');m.scrollTo({top:m.scrollTop+r.getBoundingClientRect().top-m.getBoundingClientRect().top-8,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});return}
 else if(a==='four'){S.four=!S.four;b.classList.toggle('on',S.four)}
 else if(a==='long'){S.long=!S.long;b.classList.toggle('on',S.long)}
 else if(a==='len'){S.len=b.dataset.n;S.now=-1;S.on=false;S.sh=false;$$('#tools [data-act=len]').forEach((q)=>q.classList.toggle('on',q===b));if($('main'))$('main').scrollTop=0;const st=$('.strip');if(st)st.scrollLeft=0}
 else if(b.dataset.i!==undefined){S.on=S.now===k?!S.on:true;S.now=k}
 else return;draw()};
const tools=()=>{const h=$('#tools').offsetHeight;app.style.top=(app.classList.contains('framed')?h+8:h)+'px'};
start(()=>{paint();tools();foldNow()},act);
/* pull the cover down with a finger (E) */
let y0=null;addEventListener('pointerdown',(e)=>y0=V==='e'&&e.target.closest('.pull')?e.clientY:null);addEventListener('pointerup',(e)=>{if(y0===null)return;const d=e.clientY-y0;y0=null;if(Math.abs(d)>28&&(d>0)!==S.open){S.open=d>0;$('.pull').classList.toggle('open',S.open)}});addEventListener('dragstart',(e)=>e.preventDefault());
