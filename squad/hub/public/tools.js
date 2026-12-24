// Tools: start a check, a picture or a measurement and see how it goes (4h1). Website and beta only say ready or not ready.
import { $, ago, btn, el, icon, text, title } from './ui.js';

const STATE = { waiting: 'On its way to the PC', running: 'Running', done: 'Passed', failed: 'Did not pass', stopped: 'Stopped' };
const SIZE = { phone: 'Phone, 390 wide', desktop: 'PC, 1440 wide' };
/** A choice in plain words: "/recent" is Recent, "1z-home-three" is 1z home three. */
export const choice = (from, v) => { if (from === 'sizes') return SIZE[v] ?? v; if (from === 'specs') return v; const t = v.replace(/-android\.mjs$/, '').replace(/^\//, '').replace(/[-_]/g, ' ') || 'home'; return t === 'np' ? 'Now Playing' : t.replace(/^np /, 'Now Playing, ').replace(/^./, (c) => c.toUpperCase()); };
const lasted = (ms) => { const m = Math.floor(ms / 60000); return m < 1 ? 'less than a minute' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
export function tools({ act, zoom }) {
  const root = $('#tools'), cards = new Map(), chosen = {}; let on = false, d = null, box = null, readyKey = '', beat = null;
  const readyBox = el('div', { className: 'tready' }), list = el('div', { className: 'tcards' });
  function ready() {
    const k = JSON.stringify(d.ready); if (k === readyKey) return; readyKey = k;
    readyBox.replaceChildren(...[['Website', d.ready.web], ['Beta', d.ready.beta]].map(([name, why]) => { const h = el('h2', { className: 'section' }, name); return el('div', { className: 'panel' }, el('div', { className: 'thd' }, h, el('span', { className: `pill ${why.length ? '' : 'live2'}` }, why.length ? 'Not ready' : 'Ready')), why.length > 0 && el('ul', {}, ...why.map((w) => el('li', {}, icon('warn'), el('span', {}, w))))); }));
  }
  function make(t) {
    const c = { sel: new Map(), out: el('div', { className: 'tout' }), key: null }; const h = el('h2', { className: 'section' }); title(h, t.name);
    c.go = btn('play', 'Start', async () => { c.go.disabled = true; await act('tool', { tool: t.id, args: Object.fromEntries([...c.sel].map(([k, s]) => [k, s.value])) }, 'Started.'); draw(); }, 'main');
    c.root = el('article', { className: 'panel' }, h, el('p', { className: 'soft' }, t.what), ...t.args.map((a) => { const s = el('select', { 'aria-label': `${t.name}: ${a.label}` }); s.addEventListener('change', () => { chosen[`${t.id} ${a.key}`] = s.value; }); c.sel.set(a.key, s); return el('label', { className: 'rvto' }, el('span', {}, a.label), s); }), el('div', { className: 'row' }, c.go), c.why = el('p', { className: 'soft' }), c.out);
    c.fill = () => { for (const a of t.args) { const s = c.sel.get(a.key), l = box?.[a.from] ?? [], k = l.join(); if (s.dataset.k === k) continue; s.dataset.k = k; const was = chosen[`${t.id} ${a.key}`] ?? s.value; s.replaceChildren(...l.map((v) => el('option', { value: v }, choice(a.from, v)))); if (l.includes(was)) s.value = was; } };
    return c;
  }
  function draw() {
    if (!on) return; if (!d) return root.replaceChildren(el('p', { className: 'empty' }, 'One moment.')); if (!list.parentNode) root.replaceChildren(readyBox, list, el('p', { className: 'soft tnote' }, 'These only look and measure. Nothing here puts a new version out.')); ready();
    for (const t of d.list) {
      let c = cards.get(t.id); if (!c) { c = make(t); cards.set(t.id, c); list.append(c.root); } c.fill(); const r = d.runs.find((x) => x.tool === t.id), busy = !!r && ['waiting', 'running'].includes(r.state), empty = t.args.some((a) => !(box?.[a.from] ?? []).length);
      const why = !d.on ? 'The PC that runs this is off.' : t.phone && !d.phone ? 'That PC has no phone emulator.' : empty ? 'The choices are on their way from the PC.' : ''; c.go.disabled = busy || !!why; text(c.why, why); c.why.hidden = !why; for (const s of c.sel.values()) s.disabled = busy;
      const key = JSON.stringify([r]); if (key !== c.key) {
        c.key = key; if (!r) { c.out.replaceChildren(); continue; } const src = r.pic && `/hub/api/tool-pic/${r.run}`; c.time = el('span', { className: 'soft' });
        const pic = src && el('button', { type: 'button', className: 'tpic', 'aria-label': 'See the picture in full size', onclick: () => zoom(src, pic, t.name) }, el('img', { src, alt: `${t.name}: ${Object.values(r.args).join(', ')}` }));
        c.out.replaceChildren(...[el('div', { className: 'tstate', role: 'status' }, el('span', { className: `pill ${{ done: 'live2', failed: 'worse' }[r.state] ?? ''}` }, r.stopping ? 'Stopping' : r.state === 'done' && ['web-picture', 'phone-picture', 'versions'].includes(t.id) ? 'Finished' : STATE[r.state]), c.time), t.args.length > 0 && el('p', { className: 'soft' }, t.args.map((a) => choice(a.from, r.args[a.key])).join(', ')),
          r.line && !r.text && el('p', {}, r.line), pic, r.text && el('details', { open: r.state === 'failed' || t.id === 'versions' }, el('summary', {}, el('span', {}, 'What it said'), icon('chevron-down')), el('pre', {}, r.text)), busy && !r.stopping && btn('stop', 'Stop', () => act('tool-stop', { run: r.run }, 'Stopping.'))].filter(Boolean));
      }
      if (r) text(c.time, busy ? `For ${lasted(Date.now() - r.at)}, at most ${t.minutes} min` : `${ago(new Date(r.end).toISOString())}, took ${lasted(r.end - r.at)}`);
    }
  }
  return { show(v) { on = v; clearInterval(beat); beat = v ? setInterval(draw, 20000) : null; draw(); }, take(v) { d = v; draw(); }, box(v) { box = v; draw(); }, clear() { d = box = null; readyKey = ''; clearInterval(beat); cards.clear(); list.replaceChildren(); root.replaceChildren(); } };
}
