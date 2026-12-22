// The five versions of the floating DJ button (3s6), from one template:  node make.mjs <folder with arch.woff2, serif.woff2, serifi.woff2>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), fonts = process.argv[2], b64 = (f) => fs.readFileSync(path.join(fonts, f)).toString('base64');
const V = {
  a: ['Edge tab', 'A slim tab on the edge of the screen. One tap slides the button out, a second tap opens the DJ. It slides back after 4 seconds.'],
  b: ['Quiet button', 'The same button in the same place, smaller. It shrinks and fades while you scroll or leave it alone, and wakes when you touch it.'],
  c: ['In the player bar', 'Nothing floats. The DJ is a button in the bar at the bottom, beside play and next.'],
  d: ['Beside the page title', 'Nothing floats. The DJ sits at the top of the page beside your picture, and scrolls away with the title.'],
  e: ['A dot', 'A small coloured dot on the edge. Tap it and the DJ grows out of it, ready to type. Closed, it is a dot again.'],
};
const HEAD = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="13" width="4" height="6" rx="1.6"/><rect x="17" y="13" width="4" height="6" rx="1.6"/><path d="M19 19c0 1.6-1.6 2.4-4 2.4"/><circle cx="13.6" cy="21.2" r="1"/></svg>';
const hue = [8, 190, 262, 34, 150, 330, 215, 96], cover = (i, s) => `<i class="cv" style="width:${s}px;height:${s}px;background:linear-gradient(${120 + i * 37}deg,hsl(${hue[i % 8]} 55% 46%),hsl(${hue[(i + 3) % 8]} 48% 20%))"></i>`;
const songs = ['Gold Dust', 'Latch', 'Midnight City', 'Windowlicker', 'Teardrop', 'Glue', 'Strobe', 'Archangel'], artists = ['DJ Fresh', 'Disclosure', 'M83', 'Aphex Twin', 'Massive Attack', 'Bicep', 'deadmau5', 'Burial'];
const card = (n, i) => `<div class="card">${cover(i, 132)}<b>${n}</b><small>${artists[i]} and similar</small></div>`;
const row = (n, i) => `<div class="row">${cover(i, 52)}<span><b>${n}</b><small>${artists[i]}</small></span><em>${3 + i % 3}:${10 + i * 6}</em></div>`;
const page = (k, [name, what]) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DJ button ${k.toUpperCase()}: ${name}</title><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${b64('arch.woff2')});font-weight:100 900}
@font-face{font-family:Instr;src:url(data:font/woff2;base64,${b64('serif.woff2')})}
@font-face{font-family:Instr;font-style:italic;src:url(data:font/woff2;base64,${b64('serifi.woff2')})}
*{box-sizing:border-box;margin:0}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
body{background:#08090a;color:#f4f2f6;font:400 16px/1.35 Archivo,sans-serif;min-height:100dvh;display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px}
.about{max-width:400px;font-size:14px;color:#aaa5b2}.about b{display:block;color:#f4f2f6;font-size:17px;font-weight:600}
.phone{position:relative;width:min(100%,392px);height:min(800px,calc(100dvh - 110px));min-height:560px;border-radius:30px;overflow:hidden;background:#111416;box-shadow:0 0 0 1px #ffffff24}
.scroll{position:absolute;inset:0;overflow-y:auto;padding:18px 16px 178px;background:linear-gradient(#24545b,#111416 420px);scrollbar-width:none}.scroll::-webkit-scrollbar{display:none}
.top{display:flex;align-items:center;gap:10px;margin-bottom:18px}h1{flex:1;font:400 34px/1.1 Instr}h2{font:400 26px/1.2 Instr;margin:24px 0 12px}h1 i,h2 i{font-style:italic}
.me{width:44px;height:44px;border-radius:50%;background:linear-gradient(140deg,#ff5c7a,#6c4cff);display:grid;place-items:center;font-weight:600}
.quick{display:grid;grid-template-columns:1fr 1fr;gap:10px}.quick div{display:flex;align-items:center;gap:10px;background:#ffffff0f;border-radius:16px;padding:6px;font-weight:600;font-size:14px;min-width:0}
.cv{display:block;flex:none;border-radius:10px}.line{display:flex;gap:14px;overflow-x:auto;margin:0 -16px;padding:0 16px;scrollbar-width:none}.card{width:132px;flex:none}.card b,.card small{display:block}.card b{margin-top:8px;font-size:15px;font-weight:600}
small{color:#aaa5b2;font-size:14px}.row{display:flex;align-items:center;gap:12px;height:72px}.row span{flex:1}.row b{display:block;font-weight:600}.row em{font-style:normal;color:#aaa5b2;font-size:14px;font-variant-numeric:tabular-nums}
.bar{position:absolute;left:12px;right:12px;bottom:82px;height:64px;border-radius:22px;background:linear-gradient(90deg,#24545b,#1b1c22 65%);box-shadow:inset 0 0 0 1px #ffffff24,0 8px 20px #0008;display:flex;align-items:center;gap:10px;padding:0 8px}
.bar span{flex:1;min-width:0}.bar b{display:block;font:400 21px/1.1 Instr;white-space:nowrap}.bar .ic{width:44px;height:44px;border-radius:16px;display:grid;place-items:center}.bar .play{width:50px;height:50px;border-radius:50%;background:#ea7a4e;color:#1a1208}
.tabs{position:absolute;left:0;right:0;bottom:0;height:74px;background:#0e1113;display:flex;padding:6px 8px 10px;border-top:1px solid #ffffff14}.tabs div{flex:1;display:grid;place-items:center;font-size:13px;color:#aaa5b2;border-radius:16px}.tabs .on{background:#ff4f7222;color:#ff6f8b}
/* the DJ */
.dj{position:absolute;z-index:5;display:grid;place-items:center;color:#f4f2f6;touch-action:none;user-select:none;-webkit-user-select:none}
.dj>i{position:absolute;inset:0;background:#4a2331;box-shadow:inset 0 0 0 1px #ffffff2e;border-radius:18px;z-index:-1;transition:inherit}
.dj,.dj>i,.dj svg{transition:transform .32s cubic-bezier(.2,.8,.2,1),opacity .32s,width .32s cubic-bezier(.2,.8,.2,1),height .32s cubic-bezier(.2,.8,.2,1),border-radius .32s}
.v-a .dj{right:0;bottom:176px;width:48px;height:64px}.v-a .dj>i{border-radius:18px 0 0 18px;transform:translateX(38px)}.v-a .dj svg{transform:translateX(44px);opacity:0}
.v-a .dj.out{width:60px}.v-a .dj.out>i{transform:none}.v-a .dj.out svg{transform:none;opacity:1}
.v-b .dj{right:14px;bottom:160px;width:48px;height:48px}.v-b .dj.idle{transform:scale(.72);opacity:.38}
.v-c .dj{position:relative;width:44px;height:44px}.v-c .dj>i{border-radius:16px;background:#ffffff14;box-shadow:none}
.v-d .dj{position:relative;width:44px;height:44px}.v-d .dj>i{border-radius:16px;background:#ffffff14}
.v-e .dj{right:0;bottom:172px;width:48px;height:48px}.v-e .dj>i{inset:18px 8px 18px 28px;border-radius:50%;background:#ff6f8b;box-shadow:0 0 0 4px #ff6f8b2e}.v-e .dj svg{opacity:0;transform:scale(.3)}
.left .dj:not(.v-c .dj):not(.v-d .dj){right:auto;left:14px}.left.v-a .dj{left:0}.left.v-a .dj>i{border-radius:0 18px 18px 0;transform:translateX(-38px)}.left.v-a .dj svg{transform:translateX(-44px)}.left.v-a .dj.out>i,.left.v-a .dj.out svg{transform:none}.left.v-e .dj{left:0}.left.v-e .dj>i{inset:18px 28px 18px 8px}
.off .dj{display:none}
/* its pop-ups */
.pop{position:absolute;z-index:8;left:12px;right:12px;bottom:158px;background:#17171e;border-radius:22px;box-shadow:inset 0 0 0 1px #ffffff24,0 18px 40px #000a;padding:14px;transform-origin:100% 100%;transform:scale(.6);opacity:0;visibility:hidden;transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .2s,visibility .28s}
.pop.up{transform:none;opacity:1;visibility:visible}.v-d .pop{bottom:auto;top:74px;transform-origin:80% 0}.left .pop{transform-origin:0 100%}
.ask{display:flex;gap:8px}.ask input{flex:1;min-width:0;height:48px;border-radius:16px;border:0;background:#0006;box-shadow:inset 0 0 0 1px #ffffff24;color:inherit;font:inherit;padding:0 14px}.go{height:48px;padding:0 16px;border-radius:16px;background:#f4f2f6;color:#111;font-weight:600}
.say{margin-top:10px;font-size:15px}.opt{display:flex;align-items:center;width:100%;min-height:52px;padding:0 10px;border-radius:16px;text-align:left;font-weight:500}.opt:hover,.opt:active{background:#ffffff14}.pop h3{font:400 24px/1.2 Instr;padding:2px 10px 6px}.pop p{padding:0 10px 10px;color:#aaa5b2;font-size:14px}
.tip{position:absolute;z-index:7;right:14px;bottom:226px;max-width:250px;background:#f4f2f6;color:#17171e;border-radius:16px;padding:12px 14px;font-size:14px;transition:opacity .25s}.tip b{display:block}.tip.gone{opacity:0;pointer-events:none}.v-d .tip{bottom:auto;top:72px}.v-c .tip{bottom:156px;right:100px}
.toast{position:absolute;z-index:9;left:50%;bottom:160px;transform:translate(-50%,20px);opacity:0;background:#2a2a33;border-radius:16px;padding:10px 14px;font-size:14px;white-space:nowrap;transition:.25s;pointer-events:none}.toast.up{opacity:1;transform:translate(-50%,0);pointer-events:auto}.toast button{font-weight:600;color:#ff8ca3;padding:6px 0 6px 12px}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><div class="about"><b>${k.toUpperCase()}. ${name}</b>${what} Hold it for its options.</div>
<div class="phone v-${k}" id="p"><div class="scroll" id="s"><div class="top"><h1>Good <i>evening</i></h1>${k === 'd' ? '@@' : ''}<div class="me">A</div></div>
<div class="quick">${songs.slice(0, 6).map((n, i) => `<div>${cover(i, 48)}${n}</div>`).join('')}</div><h2>Mixes for <i>you</i></h2><div class="line">${['Daily Mix 1', 'Daily Mix 2', 'Daily Mix 3', 'Daily Mix 4'].map((n, i) => card(n, i + 2)).join('')}</div>
<h2>Played <i>lately</i></h2>${songs.map(row).join('')}<h2>More like <i>Bicep</i></h2><div class="line">${['Glue', 'Atlas', 'Apricots', 'Opal'].map((n, i) => card(n, i + 4)).join('')}</div>${songs.slice().reverse().map(row).join('')}</div>
<div class="bar">${cover(0, 48)}<span><b>Gold <i>Dust</i></b><small>DJ Fresh</small></span>${k === 'c' ? '@@' : ''}<button class="ic play" aria-label="Pause"><svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor"><rect x="4" y="3" width="4.4" height="14" rx="1"/><rect x="11.6" y="3" width="4.4" height="14" rx="1"/></svg></button><button class="ic" aria-label="Next"><svg width="22" height="22" viewBox="0 0 22 22" fill="currentColor"><path d="M4 4l11 7-11 7z"/><rect x="16" y="4" width="2.6" height="14" rx="1"/></svg></button></div>
<div class="tabs"><div class="on">Home</div><div>Search</div><div>Library</div><div>Devices</div><div>Settings</div></div>${'cd'.includes(k) ? '' : '@@'}
<div class="tip" id="tip"><b>This is your DJ</b>Ask it how to do anything in FLACie. Hold it to move or hide it.</div>
<div class="pop" id="ask"><div class="ask"><input id="q" placeholder="How do I…" aria-label="Ask the DJ"><button class="go" id="go">Show me</button></div><div class="say" id="say"></div></div>
<div class="pop" id="menu"><h3>Your <i>DJ</i></h3><button class="opt" data-a="hide">Hide it for now</button>${'cd'.includes(k) ? '' : '<button class="opt" data-a="side">Move it to the other side</button>'}<button class="opt" data-a="can">What can it do?</button><button class="opt" data-a="off">Turn it off</button></div>
<div class="toast" id="toast"></div></div>
<script>
const $=i=>document.getElementById(i),p=$('p'),s=$('s'),d=$('dj'),v='${k}';let hold,held,back,idle,tt;
const shut=()=>{$('ask').classList.remove('up');$('menu').classList.remove('up');if(v=='a'){clearTimeout(back);back=setTimeout(()=>d.classList.remove('out'),4000)}rest()};
const rest=()=>{if(v!='b')return;clearTimeout(idle);d.classList.remove('idle');idle=setTimeout(()=>d.classList.add('idle'),2500)};
const toast=(t,b)=>{$('toast').innerHTML=t+'<button>'+b+'</button>';$('toast').classList.add('up');$('toast').querySelector('button').onclick=()=>{p.classList.remove('off');$('toast').classList.remove('up')};clearTimeout(tt);tt=setTimeout(()=>$('toast').classList.remove('up'),6000)};
const open=()=>{$('menu').classList.remove('up');$('ask').classList.add('up');clearTimeout(back);setTimeout(()=>$('q').focus({preventScroll:true}),250)};
d.addEventListener('pointerdown',()=>{held=false;$('tip').classList.add('gone');rest();hold=setTimeout(()=>{held=true;if(v=='a')d.classList.add('out');clearTimeout(back);$('ask').classList.remove('up');$('menu').classList.add('up')},450)});
for(const e of['pointerup','pointercancel','pointerleave'])d.addEventListener(e,()=>clearTimeout(hold));
d.addEventListener('contextmenu',e=>e.preventDefault());
d.addEventListener('click',()=>{if(held){held=false;return}if($('ask').classList.contains('up')||$('menu').classList.contains('up'))return shut();if(v=='a'&&!d.classList.contains('out')){d.classList.add('out');return shut()}open()});
s.addEventListener('pointerdown',shut);s.addEventListener('scroll',()=>{$('tip').classList.add('gone');if(v=='b'){clearTimeout(idle);d.classList.add('idle')}},{passive:true});
$('go').onclick=()=>{$('say').textContent=$('q').value.trim()?'Open Library, then New playlist. I would light up the button for you here.':'Try: make a playlist, start a jam, sleep timer.'};
$('q').onkeydown=e=>{if(e.key=='Enter')$('go').click()};
$('menu').onclick=e=>{const a=e.target.dataset.a;if(!a)return;if(a=='can'){open();$('say').textContent='It finds any page or button, changes small settings, and talks between songs.';return}shut();if(a=='side')p.classList.toggle('left');else{p.classList.add('off');toast(a=='hide'?'DJ hidden until tomorrow':'DJ off. It is in Settings','Undo')}};
setTimeout(()=>$('tip').classList.add('gone'),7000);rest();
</script></body></html>`.replace('@@', () => `<button class="dj" id="dj" aria-label="Ask the DJ"><i></i>${HEAD}</button>`);
for (const [k, x] of Object.entries(V)) { const h = page(k, x); if (!h.includes('id="dj"')) throw new Error(`no DJ in ${k}`); fs.writeFileSync(path.join(out, `${k}.html`), h); }
fs.writeFileSync(path.join(out, '..', '..', 'picks', 'dj-button.json'), JSON.stringify({ id: 'dj-button', item: '3s6', title: 'The floating DJ button', question: 'How should the DJ button sit on the page? Every version has the same options when you hold it, on phone and web.',
  options: Object.entries(V).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/dj-button/${k}.html` })), recommend: 'B' }, null, 1) + '\n');
