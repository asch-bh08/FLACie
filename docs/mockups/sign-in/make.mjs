// Five versions of the sign-in screen (3r2), from one template:  node make.mjs <folder with arch.woff2, serif.woff2, serifi.woff2>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), fonts = process.argv[2], b64 = (f) => fs.readFileSync(path.join(fonts, f)).toString('base64');
const V = {
  a: ['One button', 'One clear way in. The other two wait behind "Other ways to sign in".'],
  b: ['Three equal rows', 'All three ways in the same clean list, each with its icon. Nothing else on the page.'],
  c: ['Your server first', 'Starts with the servers it finds on your network. Tap yours and you are at the code.'],
  d: ['Cover wall', 'Album covers drift slowly behind, and the ways in rise from the bottom.'],
  e: ['Big words', 'No boxes at all: the ways in are the text itself, large and plain.'],
};
const svg = (d) => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { j: svg('<path d="M12 3c-2.4 0-9 11.6-7.9 13.9 1.2 2.4 14.6 2.4 15.8 0C21 14.6 14.4 3 12 3z"/><path d="M12 9.2c-.9 0-3.3 4.2-2.9 5 .4.9 5.4.9 5.8 0 .4-.8-2-5-2.9-5z"/>'), n: svg('<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01"/>'), p: svg('<rect x="7" y="3" width="10" height="18" rx="2.4"/><path d="M11 18h2"/>'), b: svg('<path d="M15 5l-7 7 7 7"/>'), ok: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>') };
const LOGO = '<div class="logo" aria-label="FLACie">F</div>', HEAD = '<h1>Your music, <i>everywhere</i></h1>';
const row = (k, t, go) => `<button class="r" data-go="${go}">${I[k]}<span>${t}</span></button>`;
const found = `<button class="r" data-go="code">${I.j}<span>Living room server<small>Found on this network</small></span></button>`;
const hue = [8, 190, 262, 34, 150, 330, 215, 96], wall = Array.from({ length: 24 }, (_, i) => `<i style="background:linear-gradient(${110 + i * 41}deg,hsl(${hue[i % 8]} 55% 46%),hsl(${hue[(i + 3) % 8]} 48% 18%))"></i>`).join('');
const START = {
  a: `<div class="mid">${LOGO}${HEAD}</div><button class="main" data-go="server">Sign in with Jellyfin</button><button class="link" id="more" aria-expanded="false">Other ways to sign in</button><div class="fold" id="fold"><div>${row('n', 'Sign in with a NAS', 'nas')}${row('p', 'Music on this phone', 'done')}</div></div>`,
  b: `<div class="mid">${LOGO}${HEAD}</div>${row('j', 'Sign in with Jellyfin', 'server')}${row('n', 'Sign in with a NAS', 'nas')}${row('p', 'Music on this phone', 'done')}`,
  c: `<div class="mid">${LOGO}<h1>Where is your <i>music?</i></h1></div>${found}<button class="r" data-go="server">${I.j}<span>Another Jellyfin server</span></button><div class="two"><button class="link" data-go="nas">Use a NAS</button><button class="link" data-go="done">Music on this phone</button></div>`,
  d: `<div class="wall" aria-hidden="true"><div>${wall}${wall}</div></div><div class="sheet">${HEAD}<button class="main" data-go="server">Sign in with Jellyfin</button>${row('n', 'Sign in with a NAS', 'nas')}${row('p', 'Music on this phone', 'done')}</div>`,
  e: `<div class="mid">${LOGO}</div><div class="words"><button data-go="server">Sign in with <i>Jellyfin</i></button><button data-go="nas">Use a <i>NAS</i></button><button data-go="done">Play what's on <i>this phone</i></button></div>`,
};
const top = (t) => `<button class="back" data-go="start" aria-label="Back">${I.b}</button><h1>${t}</h1>`, field = (l, v = '', t = 'text') => `<label>${l}<input type="${t}" value="${v}" autocomplete="off"></label>`;
const page = (k, [name, what]) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in ${k.toUpperCase()}: ${name}</title><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${b64('arch.woff2')});font-weight:100 900}@font-face{font-family:Instr;src:url(data:font/woff2;base64,${b64('serif.woff2')})}@font-face{font-family:Instr;font-style:italic;src:url(data:font/woff2;base64,${b64('serifi.woff2')})}
*{box-sizing:border-box;margin:0}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:left}
body{background:#08090a;color:#f4f2f6;font:400 16px/1.35 Archivo,sans-serif;min-height:100dvh;display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px}
.about{max-width:400px;font-size:14px;color:#aaa5b2}.about b{display:block;color:#f4f2f6;font-size:17px;font-weight:600}
.phone{position:relative;width:min(100%,392px);height:min(800px,calc(100dvh - 96px));min-height:560px;border-radius:30px;overflow:hidden;background:linear-gradient(#1c4046,#111416 60%);box-shadow:0 0 0 1px #ffffff24}
.pg{position:absolute;inset:0;padding:24px 24px 32px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;opacity:0;visibility:hidden;transform:translateX(28px);transition:opacity .2s,transform .28s cubic-bezier(.2,.8,.2,1),visibility .28s}.pg.on{opacity:1;visibility:visible;transform:none}#start{transform:translateX(-28px)}#start.on{transform:none}
.logo{width:72px;height:72px;border-radius:18px;background:linear-gradient(140deg,#ff5c7a,#6c4cff);display:grid;place-items:center;font:400 46px/1 Instr}h1{font:400 40px/1.08 Instr}h1 i{font-style:italic}.mid{flex:1;display:flex;flex-direction:column;justify-content:center;gap:22px}
.main{height:56px;border-radius:16px;background:#ea7a4e;color:#1a1208;font-weight:600;text-align:center;font-size:17px;flex:none}.main:active,.r:active{transform:scale(.98)}.main,.r{transition:transform .14s,background .14s}
.r{display:flex;align-items:center;gap:14px;min-height:60px;padding:8px 16px;border-radius:16px;box-shadow:inset 0 0 0 1px #ffffff3a;font-weight:500;flex:none}.r:hover{background:#ffffff0f}.r small{display:block;color:#aaa5b2;font-size:14px;font-weight:400}.link{height:48px;text-align:center;color:#d8d3dd;font-weight:500;border-radius:16px;flex:none}.two{display:grid;grid-template-columns:1fr 1fr}
.fold{display:grid;grid-template-rows:0fr;transition:grid-template-rows .28s cubic-bezier(.2,.8,.2,1);flex:none}.fold>div{overflow:hidden;display:grid;gap:10px;visibility:hidden}.fold.up{grid-template-rows:1fr}.fold.up>div{visibility:visible}
.wall{position:absolute;inset:0;overflow:hidden}.wall div{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;padding:10px;animation:up 60s linear infinite}.wall i{aspect-ratio:1;border-radius:10px}@keyframes up{to{transform:translateY(-50%)}}.wall::after{content:"";position:absolute;inset:0;background:linear-gradient(#11141633,#111416d9 58%)}
.sheet{position:relative;margin:auto -24px -32px;padding:26px 24px 32px;background:#15191b;border-radius:28px 28px 0 0;display:grid;gap:12px}.sheet h1{margin-bottom:8px;font-size:34px}
.words{display:grid;gap:4px;padding-bottom:40px}.words button{font:400 38px/1.15 Instr;min-height:68px}.words i{color:#ffa07c}
.back{width:48px;height:48px;border-radius:16px;margin-left:-12px;display:grid;place-items:center;flex:none}label{display:grid;gap:6px;font-size:15px;color:#c9c4cf}input{height:54px;border-radius:16px;border:0;background:#0006;box-shadow:inset 0 0 0 1px #ffffff3a;color:#f4f2f6;font:inherit;font-size:17px;padding:0 16px;min-width:0;width:100%}input:focus{outline:2px solid #ffa07c}
.code{font:400 76px/1 Instr;letter-spacing:.06em;margin:28px 0 12px}.p{color:#c9c4cf}.wait{display:flex;align-items:center;gap:10px;color:#c9c4cf;margin-top:8px}.wait::before{content:"";width:18px;height:18px;border-radius:50%;border:2px solid #ffffff3a;border-top-color:#ffa07c;animation:sp .8s linear infinite}@keyframes sp{to{transform:rotate(1turn)}}
.tick{width:72px;height:72px;border-radius:50%;background:#ea7a4e;color:#1a1208;display:grid;place-items:center}.tick svg{width:36px;height:36px}@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style></head><body><div class="about"><b>${k.toUpperCase()}. ${name}</b>${what}</div><div class="phone">
<div class="pg on" id="start">${START[k]}</div>
<div class="pg" id="server">${top('Your Jellyfin <i>server</i>')}${k === 'c' ? '' : found}${field(k === 'c' ? 'Its address' : 'Or type its address', '', 'url')}<button class="main" data-go="code">Continue</button></div>
<div class="pg" id="code">${top('Enter this <i>code</i>')}<div class="code">482 913</div><p class="p">In a Jellyfin app you're signed in to: Settings, then Quick Connect.</p><div class="wait">Waiting for you</div><button class="link" data-go="pass" style="margin-top:auto">Use a password instead</button></div>
<div class="pg" id="pass">${top('Your <i>account</i>')}${field('Username')}${field('Password', '', 'password')}<button class="main" data-go="done">Sign in</button><button class="link" data-go="code">Use a code instead</button></div>
<div class="pg" id="nas">${top('Your <i>NAS</i>')}${field('Address')}${field('Shared folder', 'Music')}${field('Username')}${field('Password', '', 'password')}<button class="main" data-go="done">Sign in</button></div>
<div class="pg" id="done"><div class="mid"><div class="tick">${I.ok}</div><h1>You're <i>in</i></h1></div><button class="main" data-go="start">See it again</button></div></div>
<script>let t;const go=n=>{clearTimeout(t);document.querySelectorAll('.pg').forEach(p=>p.classList.toggle('on',p.id==n));if(n=='code')t=setTimeout(()=>go('done'),5000)};document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(b.dataset.go);const m=e.target.closest('#more');if(m)m.setAttribute('aria-expanded',document.getElementById('fold').classList.toggle('up'))});</script></body></html>`;
for (const [k, x] of Object.entries(V)) fs.writeFileSync(path.join(out, `${k}.html`), page(k, x));
fs.writeFileSync(path.join(out, '..', '..', 'picks', 'sign-in.json'), JSON.stringify({ id: 'sign-in', item: '3r2', title: 'Signing in', question: 'Which first screen? The steps after it (server, code, password, NAS) are the same clean pages in every version, on phone and web.',
  options: Object.entries(V).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/sign-in/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
