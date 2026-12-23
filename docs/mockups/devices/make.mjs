// Devices (4d0): built from the Library's frame, covers and fonts plus v.js and style.css:  node make.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), read = (f) => fs.readFileSync(path.join(out, f), 'utf8').replace(/\r\n/g, '\n');
const N = {
  a: ['One big device, like Home', 'The device that plays stands on top with its cover behind it, as on Home. The others are a quiet list; a tap puts one on top.', { '.heroA>.cv': 'Cover like Home', '.oth': 'The others: a list', '.were .row': 'Your day as a list' }],
  b: ['A wall, like the Library', 'Every device is a big cover of what it plays, side by side as in the Library. A tap opens its buttons.', { '.dv2:nth-child(1) .cv': 'Every device a cover', '.mom': 'Your day as covers' }],
  c: ['One calm list', 'Every device is a line with its song, its time and its own buttons at once. Nothing to open first.', { '.listC article:nth-child(1) .tx': 'Song and buttons on every line' }],
  d: ['Home’s half circle', 'The devices stand round the one in the middle, as the covers do on Home. A tap brings one to the middle.', { '.arcD': 'Devices in a half circle', '.mom': 'Your day as covers' }],
};
let app = read('../library/app.js');
const swap = (a, b) => { if (!app.includes(a)) throw new Error(`not in app.js: ${a}`); app = app.split(a).join(b); };
swap('Your <i>library</i>', 'Your <i>devices</i>'); swap('Low Tide Club</small></span><button class="pp"', 'Velvet Static</small></span><button class="pp"'); swap("k === 'lib'", "k === 'dev'"); swap('${I.back}Library', '${I.back}Devices');
const js = [read('../library/art.js'), app, read('v.js')].join('\n'), base = read('../library/a.html');
const fonts = /@font-face\{.*?(?=\n)/.exec(base)[0], tail = base.slice(base.indexOf('\ndocument.head.append(Object.assign'));
for (const [k, [n, , d]] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Devices ${k.toUpperCase()}: ${n}</title><style>${fonts}\n${read('../library/style.css')}\n${read('style.css')}</style></head><body>
<div class="about"><div><b>${k.toUpperCase()}. ${n}</b></div><div class="seg dev"><button data-d="ph" class="on">Phone</button><button data-d="pc">PC</button></div><div class="seg"><button data-e="" class="on">Five devices</button><button data-e="1">Only this one</button></div></div>
<div class="show"><div class="fr ph" id="phf"></div><div class="pcbox" id="pcb"><div class="fr pc" id="pcf"></div></div></div>
<script>window.DIFFS = ${JSON.stringify(Object.fromEntries(Object.entries(d).map(([s, w]) => [`#pcf ${s}|${s}`, w])))}; const K='${k}';\n${js}${tail}`);
fs.writeFileSync(path.join(out, '../../picks/devices.json'), JSON.stringify({ id: 'devices', item: '4d0', title: 'The Devices page', question: 'Which Devices page? All four do everything today’s page does. Tap the devices and Play here to try them.',
  options: Object.entries(N).map(([k, [name, what]]) => ({ key: k.toUpperCase(), name, what, mockup: `docs/mockups/devices/${k}.html` })), recommend: 'A' }, null, 1) + '\n');
