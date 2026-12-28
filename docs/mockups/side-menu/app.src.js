const N={home:['home','Home'],search:['search','Search'],lib:['playlists','Library'],radio:['radio','Radio'],dev:['devices','Devices'],jam:['jam','Jam'],imp:['import','Import music'],car:['car','Car mode'],aud:['headphones','Audio test'],set:['settings','Settings'],adm:['shield','Server admin'],more:['more','More']};
let on='lib',open=true;const ic=(k)=>k==='more'?`<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${IC.more}</svg>`:sv(IC[N[k][0]]);
const it=(k)=>`<button class="it ${on===k?'on':''}" data-g="${k}">${ic(k)}<span>${N[k][1]}</span></button>`,its=(...a)=>a.map(it).join(''),cap=(t)=>`<p class="cap2">${t}</p>`,hr='<hr>';
const tiles=(...a)=>`<div class="tiles">${its(...a)}</div>`;
const REST=['dev','jam','car','imp','aud','set','adm'];
// the PC's menu
const rail={a:()=>its('home','search','lib','radio','dev')+hr+cap('More')+its('jam','car','imp','aud','set','adm'),
 b:()=>its('home','search')+cap('Your music')+its('lib','radio','imp')+cap('Play with')+its('dev','jam','car')+cap('Setup')+its('aud','set','adm'),
 c:()=>its('home','search','lib','radio','dev')+hr+its('jam','car','imp','aud')+'<i class="gap"></i>'+hr+its('set','adm'),
 d:()=>its('home','search','lib','radio','dev')+hr+`<button class="it fold ${open?'open':''}" data-more>${ic('more')}<span>More</span>${sv('<path d="M6 9l6 6 6-6"/>')}</button><div class="in ${open?'open':''}"><div>${its('jam','car','imp','aud','set','adm')}</div></div>`,
 e:()=>its('home','search','lib','radio','dev')+hr+cap('More')+tiles('jam','car','imp','aud','set','adm')};
// the phone's: four places and More, which opens the same groups
const sheet={a:()=>its(...REST),b:()=>cap('Your music')+its('imp')+cap('Play with')+its('dev','jam','car')+cap('Setup')+its('aud','set','adm'),c:()=>its('dev','jam','car','imp','aud')+hr+`<div class="pair">${its('set','adm')}</div>`,d:()=>its(...REST),e:()=>tiles(...REST)};
const body=()=>`<h1>${on==='lib'?'Your <em>library</em>':N[on][1]}</h1><p class="dim">Press anything in the menu to try it.</p><div class="al">${[0,1,2,3,5,7,9,4].map((i)=>`<div>${cv(i)}<b>${AL[i][0]}</b><small>${AL[i][1]}</small></div>`).join('')}</div>`;
start(()=>{const inMore=REST.includes(on);app.innerHTML=shell(`<div class="v${V}">${body()}</div>`,'',`${cv(5,48)}<span class="t"><b>Night Bus</b><small>Echo Harbour</small></span><button class="sq p" aria-label="Pause">${I.pause}</button>`);
 $('.rail').className='rail r'+V;$('.rail').innerHTML=rail[V]();
 $('.tabs').innerHTML=['home','search','lib','radio'].map((k)=>`<button class="${on===k?'on':''}" data-g="${k}">${ic(k)}${N[k][1]}</button>`).join('')+`<button class="${inMore||open?'on':''}" data-more>${ic('more')}More</button>`;
 if(ph)$('.shell').insertAdjacentHTML('beforeend',`<div class="veil ${open?'open':''}" data-i="veil"></div><div class="sheet s${V} ${open?'open':''}">${sheet[V]()}</div>`)},
(b)=>{if('more' in b.dataset||b.dataset.i==='veil'){open=!open;$$('.sheet,.veil,.in,.fold').forEach((e)=>e.classList.toggle('open',open));$('.tabs [data-more]')?.classList.toggle('on',open||REST.includes(on));return}
 if(b.dataset.g){on=b.dataset.g;if(ph)open=false;draw()}});
