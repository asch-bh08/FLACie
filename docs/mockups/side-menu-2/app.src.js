const N={home:['home','Home'],search:['search','Search'],lib:['playlists','Library','Songs, albums, artists, playlists'],radio:['radio','Radio','DAB radio and your stations'],dev:['devices','Devices','Play on a speaker, TV or another phone'],jam:['jam','Jam','Listen together with friends'],car:['car','Car mode','Big buttons for driving'],imp:['import','Import music','Bring playlists and songs in'],aud:['headphones','Audio test','Check your headphones'],set:['settings','Settings','Look, sound, downloads, account'],adm:['shield','Server admin','The library and who may use it'],more:['more','More']};
const K=[['Listen',['home','search','lib','radio']],['Play it',['dev','jam','car']],['Set up',['imp','aud','set','adm']]],REST=[...K[1][1],...K[2][1]],TINT=['#ee8a5c','#7fd0c4','#c3a6ff'];
let on='lib',open=true;   // (on a phone More stands open at first: closed, the five looked alike)
const ic=(k)=>k==='more'?`<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${IC.more}</svg>`:sv(IC[N[k][0]]);
const it=(k,o={})=>`<button class="it ${on===k?'on':''} ${o.c||''}" data-g="${k}" ${o.s?`style="${o.s}"`:''} aria-label="${N[k][1]}">${ic(k)}${o.bare?'':o.why&&N[k][2]?`<span><b>${N[k][1]}</b><small>${N[k][2]}</small></span>`:`<span>${N[k][1]}</span>`}</button>`;
const cap=(t)=>`<p class="cap2">${t}</p>`,kinds=(from,f)=>K.slice(from).map(f).join('');
const list=(from,o)=>kinds(from,([t,l])=>cap(t)+l.map((k)=>it(k,o)).join(''));
const rail={a:()=>list(0),
 b:()=>kinds(0,([t,l])=>`<div class="card">${cap(t)}${l.map((k)=>it(k)).join('')}</div>`),
 c:()=>list(0,{why:1}),
 d:()=>K.map(([t,l],n)=>`<div class="kind" style="--t:${TINT[n]}">${l.map((k)=>it(k)).join('')}</div>`).join(''),
 e:()=>K[0][1].map((k)=>it(k,{c:'big'})).join('')+'<hr>'+K[1][1].map((k)=>it(k)).join('')+'<i class="gap"></i>'+`<div class="foot">${K[2][1].map((k)=>it(k,{bare:1})).join('')}</div><p class="hint">${K[2][1].includes(on)?N[on][1]:'Set up'}</p>`};
// the phone's More: the same kinds after the four places in the bar
const over={a:()=>`<div class="veil ${open?'open':''}" data-i="veil"></div><div class="sheet ${open?'open':''}">${list(1)}</div>`,
 b:()=>`<div class="veil ${open?'open':''}" data-i="veil"></div><div class="sheet cards ${open?'open':''}">${kinds(1,([t,l])=>`<div class="card">${cap(t)}<div class="row">${l.map((k)=>it(k,{c:'tile'})).join('')}</div></div>`)}</div>`,
 c:()=>`<div class="page ${open?'open':''}"><h1>More</h1>${list(1,{why:1})}</div>`,
 d:()=>`<div class="veil ${open?'open':''}" data-i="veil"></div><div class="fan ${open?'open':''}">${REST.map((k)=>it(k)).map((h,i)=>h.replace('class="it','style="--d:'+(REST.length-1-i)*22+'ms;--t:'+TINT[K[1][1].includes(REST[i])?1:2]+'" class="it')).join('')}</div>`,
 e:()=>''};
// the order in the fan: Settings lowest, nearest the thumb
const FAN=['dev','jam','car','imp','aud','adm','set'];
over.d=()=>`<div class="veil ${open?'open':''}" data-i="veil"></div><div class="fan ${open?'open':''}">${FAN.map((k,i)=>`<button class="it ${on===k?'on':''}" data-g="${k}" style="--i:${FAN.length-1-i};--t:${TINT[K[1][1].includes(k)?1:2]}"><span>${N[k][1]}</span><i>${ic(k)}</i></button>`).join('')}</div>`;
const tab=(k)=>`<button class="${on===k?'on':''}" data-g="${k}">${ic(k)}<span>${N[k][1]}</span></button>`;
const bar=()=>{const lit=open||REST.includes(on),m=`<button class="${lit?'on':''}" data-more aria-expanded="${open}">${ic('more')}<span>More</span></button>`;
 if(V!=='e'||!open)return K[0][1].map(tab).join('')+m;
 return `<div class="turned"><button data-more aria-label="Back to the places">${sv('<path d="M15 5l-7 7 7 7"/>')}<span>Back</span></button>${['dev','jam','car','imp','aud','adm','set'].map(tab).join('')}</div>`};
const body=()=>`<h1>${on==='lib'?'Your <em>library</em>':N[on][1]}</h1><p class="dim">Press anything in the menu to try it.</p><div class="al">${[0,1,2,3,5,7,9,4].map((i)=>`<div>${cv(i)}<b>${AL[i][0]}</b><small>${AL[i][1]}</small></div>`).join('')}</div>`;
start(()=>{app.innerHTML=shell(`<div class="v${V}">${body()}</div>`,'',`${cv(5,48)}<span class="t"><b>Night Bus</b><small>Echo Harbour</small></span><button class="sq p" aria-label="Pause">${I.pause}</button>`);
 $('.rail').className='rail r'+V;$('.rail').innerHTML=rail[V]();$('.tabs').innerHTML=bar();$('.tabs').classList.toggle('two',V==='e'&&open);
 if(V==='a'&&ph)$('.me').insertAdjacentHTML('beforebegin',`<button class="gear ${on==='set'?'on':''}" data-g="set" aria-label="Settings">${ic('set')}</button>`);
 if(ph)$('.shell').insertAdjacentHTML('beforeend',over[V]())},
(b)=>{if('more' in b.dataset||b.dataset.i==='veil'){open=!open;if(V==='e')return draw();$$('.sheet,.veil,.page,.fan').forEach((e)=>e.classList.toggle('open',open));const m=$('.tabs [data-more]');m?.classList.toggle('on',open||REST.includes(on));m?.setAttribute('aria-expanded',open);return}
 if(b.dataset.g){on=b.dataset.g;if(ph)open=false;draw()}});
