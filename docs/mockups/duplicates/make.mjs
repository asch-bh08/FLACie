// Which doubled buttons may go (3r6), on pictures of the real pages (web-shot.mjs at 1440 x 900):  node make.mjs <folder with bar-now, bar-gone, np-now, np-gone .jpg and rects.json>
// then: node squad/board/pick.mjs mark a.html b.html c.html
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const out = path.dirname(fileURLToPath(import.meta.url)), src = process.argv[2], R = JSON.parse(fs.readFileSync(path.join(src, 'rects.json'), 'utf8')); R.top = { ...R.retro, width: R.settings.x + R.settings.width - R.retro.x };
const pic = (n) => `data:image/jpeg;base64,${fs.readFileSync(path.join(src, `${n}.jpg`)).toString('base64')}`, pc = (x) => `${(x * 100).toFixed(3)}%`;
/** A part [x, y, w, h] of a 1440 wide picture, with a mark on each [name, words]. */
const part = (title, n, [x, y, w, h], marks) => `<section><h2>${title}</h2><div class="crop" style="aspect-ratio:${w}/${h}"><div style="width:${pc(1440 / w)};left:${pc(-x / w)};top:${pc(-y / h)}"><img alt="" src="${pic(n)}">${marks.map(([k, t]) => { const r = R[k]; return `<i data-diff="${t}" style="left:${pc(r.x / 1440)};top:${pc(r.y / 900)};width:${pc(r.width / 1440)};height:${pc(r.height / 900)}"></i>`; }).join('')}</div></div></section>`;
const TOP = [400, 0, 640, 110], BAR = [920, 580, 520, 320], NP = [860, 0, 580, 150];
const V = {
  a: ['A. Only the plain doubles go', ['bar-gone', 'np-now'], ['Microphone gone here', 'Stop playing gone', null]],
  b: ["B. Now Playing's top row too", ['bar-gone', 'np-gone'], ['Microphone gone here', 'Stop playing gone', 'Retro and Settings gone']],
  c: ['C. Everything stays', ['bar-now', 'np-now'], ['Microphone stays', 'Stop playing stays', 'Retro and Settings stay']],
};
for (const [k, [name, [bar, np], [mic, stop, top]]] of Object.entries(V)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}</title><style>
body{margin:0;padding:18px;background:#0b0f11;color:#f3f0ea;font:16px/1.4 system-ui,sans-serif}main{max-width:min(460px,96vw);margin:0 auto}@media(min-width:1101px){main{max-width:720px}}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;font-weight:600;color:#b9bdb8;margin:22px 0 8px}
.crop{position:relative;overflow:hidden;border-radius:12px;border:1px solid #ffffff22}.crop>div{position:absolute;aspect-ratio:1440/900}.crop img{display:block;width:100%;height:100%}.crop i{position:absolute}</style></head><body><main><h1>${name}</h1>
<div class="cols">${part("The player bar's More menu (the Stop button stays in the bar)", bar, BAR, [['stop', stop]])}
${part('The top of every page', bar, TOP, [['mic', mic]])}
${part('The top of Now Playing', np, NP, top ? [['top', top]] : [])}</div>
</main></body></html>`);
