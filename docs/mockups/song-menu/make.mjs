// Four song menus (4d7), phone and PC, from style.css + menu.js, the app's own icons and kit.css numbers:  node make.mjs   (then pick.mjs mark a.html b.html c.html d.html)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), root = path.join(out, '../../..'), read = (f) => fs.readFileSync(path.join(out, f), 'utf8').replace(/\r/g, '');
const fonts = /@font-face\{.*?(?=\n)/.exec(read('../playlist-page/a.html'))[0];   // the app's own fonts, already in the other mockups
const kit = /tokens: start[^\n]*\n(:root \{[\s\S]*?\n\})/.exec(fs.readFileSync(path.join(root, 'ipodsync/src/FLACie.Server/wwwroot/kit.css'), 'utf8').replace(/\r/g, ''))[1];
const set = fs.readFileSync(path.join(root, 'ipodsync/src/IpodSync.Shared/Components/IconSet.g.cs'), 'utf8'), solid = /Solid = new[^{]*\{([^}]*)/.exec(set)[1], js = read('menu.js');
const I = Object.fromEntries([...set.matchAll(/\["([a-z-]+)"\] = "((?:\\.|[^"\\])*)"/g)].filter(([, n]) => js.includes(`'${n}'`) || js.includes(`I.${n}`)).map(([, n, d]) => [n, `<svg viewBox="0 0 24 24" ${solid.includes(`"${n}"`) ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${d.replace(/\\"/g, '"')}</svg>`]));
const N = {
  a: ['Cover and cards', 'The song on top with its heart and stars, two play buttons, then the rest in three cards. Longest of the four, so it scrolls.', [['Rating and saving, opened in place', { sub: 'offline', rating: 4, liked: true }]]],
  b: ['Six big buttons', 'What you do most as six big buttons, artist and album as pictures, and one short list. Fix the match and Hi-Res sit inside Song info.', [['Song info open', { sub: 'info' }]]],
  c: ['Short menu, then more', 'Only seven everyday rows. The rest is one tap further, behind the last row; on a PC it opens beside the menu.', [['After More for this song', { more: true }]]],
  d: ['Everything at once', 'Every action on one screen with no scrolling: two columns on the phone, a wide panel with the cover on a PC.', [['The DJ choice open', { sub: 'dj' }]]],
};
for (const [k, [n, , own]] of Object.entries(N)) {
  const states = [...own, ['Adding to a playlist', { sub: 'playlist' }], ['In your own playlist', { where: 'mine' }], ['A long title', { long: true }]];
  fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Song menu ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${kit}\n${read('style.css')}</style></head><body>
<div class="about"><h1>${k.toUpperCase()}. ${n}</h1><div class="ctl dev"><button data-d="0" class="on">Phone</button><button data-d="1">PC</button></div><div class="ctl"><select aria-label="Where the song is"><option value="list">Song in a list</option><option value="mine">In your playlist</option><option value="queue">In the queue</option><option value="away">Not in your library</option></select></div><div class="ctl"><button data-t="long" aria-pressed="false">Long title</button><button data-t="admin" aria-pressed="true" class="on">Admin</button></div></div>
<div class="show"><div class="box"><div class="fr ph"></div></div><div class="box"><div class="fr pc"></div></div></div>
<div class="states">${states.map(([t]) => `<figure><figcaption>${t}</figcaption><div class="box"><div class="fr ph"></div></div></figure>`).join('')}</div>
<script>const K='${k}',Q=QQ,I=${JSON.stringify(I)},TOP=I['chevron-up'].replace('<path d="M18 15l-6-6-6 6"/>','<path d="M18 18l-6-6-6 6M5 6h14"/>');
${read('../library/art.js')}
${js}
document.head.append(Object.assign(document.createElement('style'),{textContent:C.map((u,i)=>'.k'+i+'{background-image:'+u+'}').join('')+P.map((u,i)=>'.q'+i+'{background-image:'+u+'}').join('')}));
const $=(s)=>[...document.querySelectorAll(s)],box=$('.show .box'),fr=$('.show .fr'),M=[mount(fr[0],false),mount(fr[1],true,{more:K==='c'})],st={where:'list',long:false,admin:true};let dev=0;
${JSON.stringify(states.map(([, s]) => s))}.forEach((s,i)=>{const f=$('.states .fr')[i];mount(f,false,s);f.querySelectorAll('[data-diff]').forEach((e)=>e.removeAttribute('data-diff'));new MutationObserver(()=>f.querySelectorAll('[data-diff]').forEach((e)=>e.removeAttribute('data-diff'))).observe(f,{childList:true,subtree:true})});
const tiny=innerWidth===1100&&innerHeight===757;if(tiny)fr[1].querySelectorAll('[data-diff]').forEach((e)=>e.removeAttribute('data-diff'));   // the Hub's small preview: big labels, so they stand beside the phone and only there
const fit=()=>{const w=document.documentElement.clientWidth,h=innerHeight,wide=w>=1100,side=w>=1100?Math.min(190,Math.max(110,w*.11)):0,zp=wide?Math.min(1,Math.max(.72,(h-90)/844)):Math.min(1,(w-24)/390),zc=wide?Math.min(1,(w-24-22-390*zp-(tiny?282:side*2))/1040):Math.max(.6,(w-24)/1040);
box.forEach((b,i)=>{const z=i?zc:zp;fr[i].style.transform='scale('+z+')';b.style.width=(i?1040:390)*z+'px';b.style.height=(i?800:844)*z+'px';b.hidden=!wide&&dev!==i});if(tiny)document.querySelector('.show').style.paddingLeft='190px';document.querySelector('.dev').hidden=wide};
$('[data-d]').forEach((b)=>b.onclick=()=>{dev=+b.dataset.d;$('[data-d]').forEach((x)=>x.classList.toggle('on',x===b));fit()});const go=()=>M.forEach((m)=>m.set(st));
document.querySelector('select').onchange=(e)=>{st.where=e.target.value;go()};$('[data-t]').forEach((b)=>b.onclick=()=>{const t=b.dataset.t;st[t]=!st[t];b.classList.toggle('on',st[t]);b.setAttribute('aria-pressed',st[t]);go()});onresize=fit;fit();</script></body></html>`.replace('Q=QQ', `Q=${JSON.stringify(steps())}`));
}
// the phone's own quality steps (OfflineQuality.kt), so the picture has the real ones
function steps() { return ['32', '64', '96', '128', '192', '320', 'Original']; }
fs.writeFileSync(path.join(out, '../../picks/song-menu.json'), JSON.stringify({ id: 'song-menu', item: '4d7', title: 'The song menu', question: 'Which menu for the three dots on a song? Every action of today is in all four, and you can tap through them.', options: Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/song-menu/${k}.html` })), recommend: 'B' }, null, 1) + '\n');
