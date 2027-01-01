// Home's circle selector: which cover is picked (5b5), five marks on today's Home, web and phone. Made-up covers and stations.
// node docs/mockups/home-picked/make.mjs   (home.css and home.js here are today's Home; ../home-behind uses them too)
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '../../..'), read = (...f) => fs.readFileSync(path.join(...f), 'utf8').replace(/\r/g, '');
export function make(out, title, N, more = '') {
  const faces = read(here, '../status/a.html').match(/@font-face\{[^}]+\}/g).join(''), set = read(root, 'ipodsync/src/IpodSync.Shared/Components/IconSet.g.cs'), solid = /Solid = new[^{]*\{([^}]*)/.exec(set)[1];
  const want = 'search mic wave lines home radio devices jam car import headphones settings shield shuffle prev next repeat play pause heart more volume star queue playlists'.split(' ');
  const svg = (d, fill) => `<svg viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true">${d}</svg>`;
  const I = Object.fromEntries([...set.matchAll(/\["([a-z0-9-]+)"\] = "((?:\\.|[^"\\])*)"/g)].filter(([, n]) => want.includes(n)).map(([, n, d]) => [n, svg(d.replace(/\\"/g, '"'), solid.includes(`"${n}"`))]));
  for (const n of want) if (!I[n]) throw new Error(`no icon ${n}`);
  const sw = (k, l) => `<span role="group">${l.map(([v, n]) => `<button data-k="${k}" data-v="${v}">${n}</button>`).join('')}</span>`;
  const tools = sw('now', [[0, 'New'], [1, 'As it is now']]) + sw('light', [[0, 'Dark'], [1, 'Light']]) + more + sw('view', [['both', 'Both'], ['pc', 'Web'], ['ph', 'Phone']]) + '<span><button data-k="lab" data-v="0">Labels</button></span>';
  for (const [k, n] of Object.entries(N)) fs.writeFileSync(path.join(out, `${k}.html`), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} ${k.toUpperCase()}: ${n}</title><style>${faces}\n${read(here, 'home.css')}\n${read(out, 'app.css')}</style></head><body><div id="tools">${tools}</div><div id="show"><div class="box"><div class="fr pc"></div></div><div class="box"><div class="fr ph"></div></div></div><script>window.V='${k.toUpperCase()}';const I=${JSON.stringify(I)};\n${read(here, '../library/art.js')}\n{${read(out, 'app.js')}\n${read(here, 'home.js')}}</script></body></html>`);
  execFileSync(process.execPath, [path.join(root, 'squad/board/pick.mjs'), 'mark', ...Object.keys(N).map((k) => path.join(out, `${k}.html`))]); console.log(Object.keys(N).length, 'made in', path.basename(out));
}
if (path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) make(here, 'Home circle, which is picked', { a: 'White ring with a gap', b: 'The others step back', c: 'Larger, in front', d: 'One frame round both', e: 'A tick on its corner' });
