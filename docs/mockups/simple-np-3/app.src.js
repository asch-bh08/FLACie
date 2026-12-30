const g=(n)=>`<svg viewBox="0 0 24 24" fill="${['more','play','pause','prev','next'].includes(n)?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
const TR=[['Night Bus','Echo Harbour',5],['Paper Boats','Mira Vale',3],['The Night the Ferry Waited for Us','Aurora Fields',9],['Red Petal','The Lanterns',4],['Soft Wires','Unit Four',10],['Ridge Line','Ena Brook Trio',2],['Arches','Kade Seven',7],['Undergrowth','Fernhouse',11]];
const S={at:0,run:true,like:false,sh:false,rep:false,full:false,p:null,tab:'queue',flip:false,up:false,vol:64,speed:'1×',sleep:'Off',fade:'3 s',even:true,auto:true,dj:false,say:''};
const t=()=>TR[S.at],cover=(c='')=>`<i class="cv ${c}" style='--art:${C[t()[2]]}'></i>`,btn=(act,icon,label,c='',extra='')=>`<button class="b ${c}" data-act="${act}" aria-label="${label}" ${extra}>${g(icon)}</button>`;
const like=()=>btn('like',S.like?'heart-fill':'heart','Like',S.like?'lit':''),songMore=()=>btn('panel','more','More for this song','','data-p="song"');
const name=(side=1)=>`<div class="title">${side?like():''}<div class="nm"><h1>${t()[0]}</h1><p>${t()[1]}</p></div>${side?songMore():''}</div>`;
const seek=()=>`<div class="seek"><time>1:24</time><span><i></i></span><time>3:48</time></div>`;
const ctl=()=>`<div class="ct">${btn('sh','shuffle','Shuffle',S.sh?'lit':'')}${btn('prev','prev','Previous')}${btn('run',S.run?'pause':'play',S.run?'Pause':'Play','pp')}${btn('next','next','Next')}${btn('rep','repeat','Repeat',S.rep?'lit':'')}</div>`;
const rows=(all)=>TR.map((s,i)=>[s,i]).slice(all?0:S.at+1).map(([s,i])=>`<button class="qr ${i===S.at?'on':''}" data-i="${i}">${cv(s[2],44)}<span><b>${s[0]}</b><small>${s[1]}</small></span></button>`).join('')||'<p class="dim">The queue ends here.</p>';
const qhead=(extra='')=>`<div class="qhead"><h2>Up <em>next</em></h2>${extra}${btn('auto','radio','Autoplay when the queue ends',S.auto?'lit':'',`aria-pressed="${S.auto}"`)}${btn('saveq','plus','Save the queue as a playlist')}${btn('savef','download','Save these songs’ files')}</div>`;
const chip=(k,v)=>`<button class="ch ${S[k]===v?'lit':''}" data-act="set" data-k="${k}" data-v="${v}">${v}</button>`,line=(label,k,a)=>`<div class="ln"><span>${label}</span><div>${a.map((v)=>chip(k,v)).join('')}</div></div>`;
const item=(icon,label,act='say',p='')=>`<button class="itm" data-act="${act}" ${p?`data-p="${p}"`:''} data-w="${label}">${g(icon)}<span>${label}</span></button>`;
const P={
 lyrics:['Lyrics',()=>`<div class="ly">${['Streetlights count the stops for me','The window holds a second town','I ride until the quiet part','And nobody is getting down','The driver hums a low refrain'].map((l,i)=>`<p class="${i===2?'now':''}">${l}</p>`).join('')}<div class="ly-t">${item('gauge','Lyrics timing')}</div></div>`],
 graphs:['Graphs',()=>`<div class="gph">${Array.from({length:48},(_,i)=>`<i style="height:${20+75*Math.abs(Math.sin(i*.6)*Math.cos(i*.17))}%;animation-delay:${-i*70}ms"></i>`).join('')}</div>`],
 info:['Info',()=>`<dl>${[['Quality','FLAC, 24-bit, 96 kHz'],['Album','Night Lines, track 4'],['Year','2021'],['Played','12 times'],['Tempo and key','126 BPM, A minor'],['Why this song','It follows your late drives']].map(([a,b])=>`<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>`],
 sound:['Sound',()=>`<div class="ln"><span>Volume</span><input type="range" min="0" max="100" value="${S.vol}" aria-label="Volume"></div>${line('Speed','speed',['0.75×','1×','1.25×','1.5×'])}${line('Sleep timer','sleep',['Off','15 min','30 min','End of song','End of album'])}${line('Fade between songs','fade',['Off','3 s','6 s','12 s'])}<div class="ln"><span>Even out volume</span><div><button class="ch ${S.even?'lit':''}" data-act="even" aria-pressed="${S.even}">${S.even?'On':'Off'}</button></div></div><div class="ln"><span>Equaliser</span><div class="eqs">${[55,72,48,60,80].map((v)=>`<i><b style="height:${v}%"></b></i>`).join('')}</div></div>`],
 play:['Play it',()=>`<div class="grid">${item('devices','Devices')}${item('jam','Jam')}${item('car','Car mode')}</div>`],
 song:['This song',()=>`<div class="grid">${item('plus','Add to playlist')}${item('queue','Add to queue')}${item('albums','Go to album')}${item('artists','Go to artist')}${item('share','Share')}${item('download','Save the file')}${item('radio','Start a radio')}${item('info','Info','panel','info')}</div>`],
 extra:['More',()=>`<div class="grid">${item(S.dj?'x':'dj',S.dj?'DJ off':'DJ on','dj')}${item('mic','Talk to FLACie')}${item('swap','Swap sides')}${item('retro','Retro')}${item('settings','Settings','panel','settings')}</div>`],
 settings:['Settings',()=>`<div class="ln"><span>Now Playing view</span><div><button class="ch ${S.full?'':'lit'}" data-act="simple">Simple</button><button class="ch ${S.full?'lit':''}" data-act="full">Full</button></div></div><p class="dim">Full is the normal one. The same switch is at the top of Now Playing.</p>`]};
const sec=(k,c='')=>`<section class="card ${c}"><h3>${P[k][0]}</h3>${P[k][1]()}</section>`;
const tile=(k,icon,label=P[k][0])=>`<button class="itm" data-act="panel" data-p="${k}">${g(icon)}<span>${label}</span></button>`;
const ALL=[['lyrics','lyrics'],['graphs','wave'],['sound','volume-2'],['play','devices'],['song','plus'],['info','info'],['extra','more']];
// what the full view has and the simple one had not: quality, 10 seconds back and on, volume beside the player, Info, Why this song
const jump=(d)=>`<button class="b j" data-act="say" data-w="${d<0?'10 seconds back':'10 seconds on'}" aria-label="${d<0?'Back 10 seconds':'Forward 10 seconds'}">${d<0?'−10':'+10'}</button>`;
const ctl2=()=>ctl().replace('<div class="ct">','<div class="ct c2">').replace(/(<button class="b [^"]*" data-act="prev")/,jump(-10)+'$1').replace(/(<button class="b [^"]*" data-act="rep")/,jump(10)+'$1');
const vol=()=>`<label class="vol">${g('volume-2')}<input type="range" min="0" max="100" value="${S.vol}" aria-label="Volume"></label>`;
const quality=()=>`<div class="tags"><span>FLAC 24/96</span><span>126 BPM</span><span>A minor</span></div>`;
const face=(more='')=>`<div class="face">${cover()}<div class="fx">${name()}${quality()}${seek()}${ctl2()}${vol()}${more}</div></div>`;
const head=(auto)=>`<div class="qhead"><h2>Up <em>next</em></h2>${auto?`<button class="pill au ${S.auto?'lit':''}" data-act="auto" aria-pressed="${S.auto}">Autoplay ${S.auto?'on':'off'}</button>`:''}${btn('saveq','plus','Save the queue as a playlist')}${btn('savef','download','Save these songs’ files')}</div>`;
const ends=()=>`<button class="ends" data-act="auto" aria-pressed="${S.auto}"><span><b>Keep playing when this ends</b><small>${S.auto?'Similar songs follow':'It stops after the last song'}</small></span><i class="tg ${S.auto?'on':''}"></i></button>`;
const queue=(auto)=>`<section class="col q">${head(auto)}<div class="sc">${rows()}${auto?'':ends()}</div></section>`;
const words=()=>`<section class="col w"><div class="qhead"><h2>Lyrics</h2>${btn('panel','info','Info','','data-p="info"')}</div><div class="sc">${P.lyrics[1]()}</div></section>`;
const groups=(k)=>k.map((x)=>sec(x)).join('');
const seg=(l)=>`<div class="tabs4" role="tablist">${l.map(([k,i,n])=>`<button role="tab" aria-selected="${S.tab===k}" class="${S.tab===k?'on':''}" data-act="tab" data-p="${k}">${g(i)}<span>${n}</span></button>`).join('')}</div>`;
const strip=()=>`<div class="chips">${[['graphs','wave'],['sound','eq'],['play','devices'],['song','plus'],['info','info'],['extra','more']].map(([k,i])=>`<button class="pill" data-act="panel" data-p="${k}">${g(i)}<span>${P[k][0]}</span></button>`).join('')}</div>`;
const VIEW={
 a:()=>`<div class="cols3">${face()}${queue(true)}<section class="col r"><div class="sc">${sec('lyrics')}${groups(['graphs','sound','play','song','info','extra'])}</div></section></div>`,
 b:()=>{if(S.tab==='queue')S.tab='lyrics';return`<div class="cols3">${face()}${queue()}<section class="col r">${seg([['lyrics','lyrics','Lyrics'],['graphs','wave','Graphs'],['sound','eq','Sound'],['more','more','More']])}<div class="sc">${S.tab==='more'?groups(['play','song','info','extra']):P[S.tab][1]()}</div></section></div>`},
 c:()=>`<div class="cols3">${queue()}${face(strip())}${words()}</div>`,
 d:()=>`<div class="cols3">${face(strip())}<div class="half">${queue()}${words()}</div></div>`,
 e:()=>`<div class="top1">${face()}</div><div class="cols3">${queue()}${words()}<section class="col r"><div class="sc">${groups(['sound','play','song','graphs','info','extra'])}</div></section></div>`};
const FULL=()=>`<div class="full">${cover()}<div class="tags"><span>FLAC 24/96</span><span>126 BPM</span><span>A minor</span></div>${name()}<div class="gph">${P.graphs[1]().slice(17,-6)}</div>${ctl()}<button class="pill" data-act="panel" data-p="song">${g('queue')}<span>Next: ${TR[(S.at+1)%TR.length][0]}</span></button></div>`;
// a panel opened from a button: the card the DJ's pop-up uses (B and D show some of them in place instead)
const inPlace=()=>!S.full&&V==='-'&&['lyrics','graphs','sound','play'].includes(S.p);
const paint=()=>{const was=$$('.sc,.cols3').map((x)=>[x.scrollTop,x.scrollLeft]);const sc=$('.scroll')?.scrollTop??0,ch=$('.chips')?.scrollLeft??0;app.style.setProperty('--pc',AL[t()[2]][2]);
 app.innerHTML=`<div class="np v${S.full?'full':V}"><header>${btn('close','chevron-down','Close Now Playing')}<div class="sw" role="group" aria-label="View">${['Simple','Full'].map((w)=>`<button data-act="${w.toLowerCase()}" class="${S.full===(w==='Full')?'on':''}" aria-pressed="${S.full===(w==='Full')}">${w}</button>`).join('')}</div>${btn('dj','dj',S.dj?'DJ is on':'DJ',S.dj?'lit':'')}</header>${S.full?FULL():VIEW[V]()}${S.p&&!inPlace()?`<button class="scrim" data-act="shut" aria-label="Close"></button><div class="pop" role="dialog" aria-label="${P[S.p][0]}"><div class="ph-h"><h2>${P[S.p][0]}</h2>${btn('shut','x','Close')}</div>${P[S.p][1]()}</div>`:''}${S.say?`<div class="toast" role="status">${S.say}</div>`:''}</div>`;
 if($('.scroll'))$('.scroll').scrollTop=sc;if($('.chips'))$('.chips').scrollLeft=ch;$$('.sc,.cols3').forEach((x,i)=>{if(was[i]){x.scrollTop=was[i][0];x.scrollLeft=was[i][1]}})};
let tm;const say=(w)=>{S.say=w;clearTimeout(tm);tm=setTimeout(()=>{S.say='';$('.toast')?.remove()},1500)};
start(paint,(b,a)=>{const n=TR.length,p=b.dataset.p;
 if(a==='run')S.run=!S.run;else if(a==='next')S.at=(S.at+1)%n;else if(a==='prev')S.at=(S.at+n-1)%n;else if(a==='like')S.like=!S.like;else if(a==='sh')S.sh=!S.sh;else if(a==='rep')S.rep=!S.rep;else if(a==='auto')S.auto=!S.auto;else if(a==='even')S.even=!S.even;
 else if(a==='dj'){S.dj=!S.dj;say(S.dj?'DJ on':'DJ off')}else if(a==='set')S[b.dataset.k]=b.dataset.v;else if(a==='panel')S.p=S.p===p&&inPlace()?null:p;else if(a==='shut')S.p=null;else if(a==='tab')S.tab=p;else if(a==='up')S.up=!S.up;
 else if(a==='flip'){S.flip=!S.flip;$('.turn').classList.toggle('flip',S.flip);$('.front').inert=S.flip;$('.back').inert=!S.flip;return}
 else if(a==='simple'||a==='full'){S.full=a==='full';S.p=null;S.flip=false}
 else if(a==='close')say('Now Playing closes');else if(a==='saveq')say('Queue saved as a playlist');else if(a==='savef')say('Saving the files');else if(a==='say'){say(b.dataset.w);S.p=null}
 else if(b.dataset.i!==undefined){S.at=+b.dataset.i;S.run=true}else return;draw()});
document.addEventListener('input',(e)=>{if(e.target.type==='range')S.vol=+e.target.value});
/* E: pull the queue up or down with a finger */
let y0=null;addEventListener('pointerdown',(e)=>y0=e.target.closest('.grip,.ve .qhead h2')?e.clientY:null);addEventListener('pointerup',(e)=>{if(y0===null)return;const d=e.clientY-y0;y0=null;if(Math.abs(d)>30){S.up=d<0;$('.cols').classList.toggle('up',S.up)}});
