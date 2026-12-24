// Three ways to make the Radio page say what each kind of radio is and how to use it (3w4).  node docs/mockups/radio-page/make.mjs, then pick.mjs mark
// The fonts come out of an earlier mockup, so nothing outside the repo is needed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url));
const faces = fs.readFileSync(path.join(out, '../status/a.html'), 'utf8').match(/@font-face\{[^}]+\}/g).join('');
const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = { dab: svg('<path d="M5 9h14v10H5zM8 9l8-5M8 14h4"/><circle cx="16" cy="14" r="1.6"/>'), own: svg('<path d="M4 12a8 8 0 0 1 16 0M7.5 12a4.5 4.5 0 0 1 9 0"/><circle cx="12" cy="13" r="1.4"/><path d="M12 15v5"/>'), mix: svg('<path d="M4 7h3l10 10h3M4 17h3l3-3M14 10l3-3h3M18 5l2 2-2 2M18 15l2 2-2 2"/>'), go: svg('<path d="M9 6l6 6-6 6"/>'), find: svg('<circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/>') };
const K = {
  dab: { n: 'DAB radio', c: '#ff8f73', what: 'Real stations with presenters and adverts, on air now.', how: 'Tap one to listen. You cannot skip.', chips: ['On air now', 'No skipping', 'Heart keeps the song'] },
  own: { n: 'Live stations', c: '#6fd3e0', what: 'Made from your own library, always playing. Everyone hears the same second.', how: 'Tap to join in the middle of a song. Join privately to skip.', chips: ['Your songs', 'Listen together', 'Always on'] },
  mix: { n: 'Mixes', c: '#c7a6ff', what: 'An endless playlist about one artist, style or theme, only for you.', how: 'Tap to start at the first song. Skip as much as you like.', chips: ['Only for you', 'Skip freely', 'Save as playlist'] },
};
const T = {
  dab: [['KISS DANCE', '#c2202c,#5d0d16', 'Waiting All Night', 'Rudimental'], ['Capital', '#1d62d6,#0b2a66', 'Houdini', 'Dua Lipa'], ['Radio 1', '#2b2b31,#0c0c10', 'News', 'on the hour']],
  own: [['Big Room', '#b5303f,#f08c4b', 'No Good', 'The Prodigy'], ['Hands Up', '#1f5f8f,#63c7d6', 'Skeletons', 'Yeah Yeah Yeahs'], ['Night Bus', '#5b3aa0,#dd77bd', 'Midnight City', 'M83']],
  mix: [['Drum and bass', '#3b7a57,#12301f', 'From your drum and bass', ''], ['GTA 6', '#d4568f,#472a7a', "The game's stations", ''], ['Workout', '#d67a1d,#5e2b08', 'Fast songs', '']],
};
const tiles = (k, tag, diff) => `<div class="tiles">${T[k].map(([n, g, a, b], i) => `<div class="t"><div class="art" style="background:linear-gradient(150deg,${g})">${tag ? `<span class="tag" style="--c:${K[k].c}"${i === 0 && diff ? ` data-diff="${diff}"` : ''}>${{ dab: 'ON AIR', own: 'YOUR SONGS', mix: 'MIX' }[k]}</span>` : ''}<b>${n}</b></div><span>${a}</span><small>${b}</small></div>`).join('')}</div>`;
const h2 = (t, more) => `<div class="sh"><h2>${t}</h2>${more ? `<i class="btn">${more}</i>` : ''}</div>`;
const find = (t = 'Find a station or make a mix') => `<div class="find">${I.find}<span>${t}</span></div>`;
const V = {
  a: ['Three doors', `${find()}
    <div class="doors" data-diff="Three kinds, explained">${['dab', 'own', 'mix'].map((k) => `<div class="door" style="--c:${K[k].c}"><i class="ic">${I[k]}</i><div><b>${K[k].n}</b><p>${K[k].what}</p>${`<p class="how"${k === 'dab' ? ' data-diff="How to use it"' : ''}>${K[k].how}</p>`}</div><i class="go">${I.go}</i></div>`).join('')}</div>
    ${h2('Go on listening')}<div data-diff="Only what you use">${tiles('dab', true)}</div>`],
  b: ['One kind at a time', `<div class="tabs" data-diff="Tabs: one kind each">${['dab', 'own', 'mix'].map((k) => `<span class="${k === 'dab' ? 'on' : ''}" style="--c:${K[k].c}">${K[k].n}</span>`).join('')}</div>
    <div class="say" style="--c:${K.dab.c}" data-diff="What it is, how it works"><p>${K.dab.what}</p><p class="how">${K.dab.how}</p></div>
    ${find('Find a DAB station')}
    ${h2('Your stations')}${tiles('dab')}
    ${h2('Popular near you', 'Manchester')}${tiles('dab')}`],
  c: ['One page, clear parts', `${find()}${['dab', 'own', 'mix'].map((k, i) => `<section class="part" style="--c:${K[k].c}"><div class="ph"><i class="ic">${I[k]}</i><h2>${K[k].n}</h2><i class="btn">See all</i></div><p>${K[k].what}</p><div class="chips"${i === 0 ? ' data-diff="Three facts per kind"' : ''}>${K[k].chips.map((c) => `<span>${c}</span>`).join('')}</div>${tiles(k, true, i === 0 ? 'Label on every cover' : '')}</section>`).join('')}`],
};
const css = `@media(max-width:700px){body{padding:24px 12px!important}}*{box-sizing:border-box;margin:0}body{background:#0b0d0f;color:#f3f1ee;font:400 15px/1.4 Archivo,system-ui,sans-serif;display:flex;flex-wrap:wrap;gap:40px;justify-content:center;padding:48px 24px 48px 210px}
.ph0{width:390px;max-width:100%}.wide{width:860px;max-width:100%}.cap{color:#a5a2a0;font-size:13px;margin:0 0 10px}.scr{background:#111416;border:1px solid #ffffff1f;border-radius:30px;padding:26px 16px 30px;overflow:hidden}.wide .scr{border-radius:18px;padding:30px 28px}
h1{font:400 32px/1.1 Instr,Georgia,serif;margin:0 0 16px}h2{font-size:18px;font-weight:650}.find{display:flex;gap:10px;align-items:center;height:52px;border:1px solid #ffffff24;background:#ffffff12;border-radius:14px;padding:0 14px;color:#a5a2a0;margin-bottom:20px}svg{width:22px;height:22px;display:block;flex:none}
.sh{display:flex;justify-content:space-between;align-items:center;margin:24px 0 12px}.btn{font-style:normal;font-weight:650;font-size:13px;border:1px solid #ffffff30;border-radius:12px;padding:8px 12px}
.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.wide .tiles{grid-template-columns:repeat(3,180px)}.t{min-width:0}.t span,.t small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.t>span{font-size:13px;font-weight:650;margin-top:7px}.t small{font-size:13px;color:#a5a2a0;min-height:18px}
.art{position:relative;aspect-ratio:1;border-radius:14px;display:flex;align-items:flex-end;padding:9px}.art b{font-size:15px;line-height:1.1;text-shadow:0 1px 8px #0009}.wide .art b{font-size:18px}.t .tag{position:absolute;top:8px;left:8px;margin:0;font-size:11px;font-weight:700;letter-spacing:.03em;color:#111;background:var(--c);border-radius:6px;padding:2px 6px}
.doors{display:grid;gap:10px}.wide .doors{grid-template-columns:repeat(3,1fr)}.door{display:flex;gap:13px;align-items:flex-start;padding:15px 13px;border-radius:18px;background:color-mix(in srgb,var(--c) 13%,#171a1d)}.door>div{flex:1;min-width:0}.door b{font-size:18px}.door p{font-size:15px;margin-top:3px}.how{color:#b9b5b1;font-size:13px!important}.ic{color:var(--c)}.ic svg{width:28px;height:28px}.go{align-self:center;opacity:.6}.wide .go{display:none}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);background:#ffffff10;border-radius:14px;padding:4px;margin-bottom:14px}.tabs span{text-align:center;font-weight:650;padding:11px 2px;border-radius:11px;color:#bbb7b3}.tabs .on{background:var(--c);color:#111}.say{border-radius:16px;padding:14px;background:color-mix(in srgb,var(--c) 13%,#171a1d);margin-bottom:16px}.say .how{margin-top:4px}
.part{margin-top:28px}.ph{display:flex;gap:10px;align-items:center}.ph h2{flex:1}.part>p{margin:6px 0 10px}.chips{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}.chips span{font-size:13px;border-radius:9px;padding:4px 9px;background:color-mix(in srgb,var(--c) 17%,transparent)}`;
for (const [k, [name, body]] of Object.entries(V)) {
  const plain = body.replace(/ data-diff="[^"]*"/g, '');
  fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Radio ${k.toUpperCase()}: ${name}</title><style>${faces}${css}</style></head><body>
<div class="ph0"><p class="cap">Phone app, and the web on a phone</p><div class="scr"><h1>Radio</h1>${body}</div></div><div class="wide"><p class="cap">Web on a computer</p><div class="scr"><h1>Radio</h1>${plain}</div></div></body></html>`);
}
