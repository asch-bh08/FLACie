// The PCs: how busy they are, what is using them, and each account's share.
import { $, ago, btn, el, icon, ring, svg, text } from './ui.js';
import { programs } from './links.js';
import { letter, pcName, sign, who } from './people.js';

const gb = (mb) => (mb >= 10240 ? `${Math.round(mb / 1024)} GB` : mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb} MB`), tone = (v) => (v === null ? 'none' : v >= 95 ? 'bad' : v >= 85 ? 'warn' : '');
export function machines({ accounts, colour, act = () => {}, control = () => false }) {
  let list = [], on = false; const cards = new Map(), at = (id) => accounts().findIndex((a) => a.id === id);
  const share = (id) => { for (const m of list) { const a = !m.off && m.accounts.find((x) => x.id === id); if (a) return [a.cpu !== null && `${Math.round(a.cpu)}% CPU`, a.memMb !== null && gb(a.memMb)].filter(Boolean).join(', ') || null; } return null; };
  const badge = (id) => { const a = accounts()[at(id)]; if (!a) return null; const s = sign(at(id), letter(who(a.label)[0])); s.style.setProperty('--c', colour(id)); return s; };
  function chart(past) {
    const w = 300, h = 60, t1 = past.at(-1)[0], t0 = t1 - 30 * 60000, path = (i) => { let d = '', up = true; for (const p of past) { if (p[i] === null) { up = true; continue; } d += `${up ? 'M' : 'L'}${(((p[0] - t0) / (t1 - t0)) * w).toFixed(1)} ${(h - 2 - (p[i] / 100) * (h - 4)).toFixed(1)}`; up = false; } return d; };
    return svg('svg', { viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', role: 'img', 'aria-label': 'The last 30 minutes: processor and memory' }, svg('path', { d: `M0 ${h - 1}H${w}M0 ${h / 2}H${w}`, class: 'grid' }), svg('path', { d: path(2), class: 'mem' }), svg('path', { d: path(1), class: 'cpu' }));
  }
  function make() {
    const c = { name: el('h2'), sub: el('p', { className: 'soft' }), warn: el('div'), rings: el('div', { className: 'mrings' }), chart: el('div', { className: 'mchart' }), disks: el('div', { className: 'mdisks' }), acc: el('div', { className: 'maccs' }), top: el('ul', { className: 'mtopl' }), own: el('div', { className: 'acts' }), gauges: new Map() };
    c.root = el('article', { className: 'mach' }, el('div', { className: 'mhd' }, c.name, c.sub), c.warn, c.rings, c.chart, el('p', { className: 'key' }, el('span', { className: 'cpu' }, 'Processor'), el('span', { className: 'mem' }, 'Memory'), el('span', {}, 'Last 30 minutes')), c.disks, c.acc, c.own, el('h3', {}, 'Using it most'), c.top); return c;
  }
  function gauge(c, k, v, note) {
    let g = c.gauges.get(k); if (!g) { g = { r: ring('big'), note: el('small') }; g.pct = el('b'); g.r.mid.append(g.pct, el('small', {}, k)); g.root = el('div', {}, g.r.root, g.note); c.gauges.set(k, g); c.rings.append(g.root); }
    g.root.hidden = v === null; text(g.pct, `${v ?? 0}%`); g.r.root.className = `ring big ${tone(v)}`; g.r.set((v ?? 0) / 100); text(g.note, note ?? '');
  }
  // Where they work: All, Servers, or any PCs one by one, and how many accounts. Nothing changes until Switch.
  let places = [], pick = null, drawnOn = '';
  function where() {
    const box = $('#workon'), acc = accounts(), names = [...new Set(acc.map((a) => who(a.label)[0].split(' (')[0]))]; box.hidden = !control() || !places.length; if (box.hidden) return;
    const now = { pcs: places.filter((m) => !m.rest).map((m) => m.host), count: Math.max(1, new Set(acc.filter((a) => a.state !== 'stopped' && a.state !== 'signed-out').map((a) => who(a.label)[0].split(' (')[0])).size) };
    const p = pick ?? now, servers = places.filter((m) => !/pc$/i.test(m.host)).map((m) => m.host), all = places.map((m) => m.host), same = (x, y) => x.length === y.length && x.every((h) => y.includes(h)), key = JSON.stringify([p, now, places.map((m) => [m.host, pcName(m.host), m.off]), names]);
    if (key === drawnOn) return; drawnOn = key; const set = (o) => { pick = { ...p, ...o }; where(); };
    const chip = (t, on, go, ic) => { const b = btn(ic, t, go); b.classList.add('wchip'); b.setAttribute('aria-pressed', String(on)); return b; };
    const go = btn('swap', 'Switch', async () => { go.disabled = true; try { await act('work-on', { pcs: p.pcs, count: p.count }); } finally { pick = null; drawnOn = ''; where(); } }); go.classList.add('primary'); go.disabled = !p.pcs.length || (same(p.pcs, now.pcs) && p.count === now.count);
    box.replaceChildren(el('h2', {}, 'Where they work'),
      el('div', { className: 'wrow', role: 'group', 'aria-label': 'PCs' }, chip('All', same(p.pcs, all), () => set({ pcs: all }), 'pc'), chip('Servers', same(p.pcs, servers), () => set({ pcs: servers }), 'pc'), el('i', { className: 'wsep' }),
        ...places.map((m) => chip(m.off ? `${pcName(m.host)} (off)` : pcName(m.host), p.pcs.includes(m.host), () => set({ pcs: p.pcs.includes(m.host) ? p.pcs.filter((h) => h !== m.host) : [...p.pcs, m.host] }), 'pc'))),
      el('div', { className: 'wrow', role: 'group', 'aria-label': 'How many accounts' }, ...names.map((_, i) => chip(i ? `${i + 1} accounts` : '1 account', p.count === i + 1, () => set({ count: i + 1 }), 'artists'))), go);
  }
  function show() {
    const warn = list.flatMap((m) => (m.off ? [] : m.warn.map((w) => `${pcName(m.host)}: ${w}`))); $('#mwarn').hidden = !warn.length; text($('#mwarn span'), warn.join(' ')); if (!on) return; where();
    $('#nomach').hidden = list.length > 0; for (const [k, c] of cards) if (!list.some((m) => m.host === k)) { c.root.remove(); cards.delete(k); }
    for (const m of list) {
      let c = cards.get(m.host); if (!c) { c = make(); cards.set(m.host, c); $('#machs').append(c.root); } const mem = m.mem && Math.round((100 * m.mem.usedMb) / m.mem.totalMb);
      text(c.name, pcName(m.host)); text(c.sub, [m.off ? `Last heard ${ago(new Date(m.at).toISOString())}` : '', m.cpu.model, m.cpu.cores && `${m.cpu.cores} cores`].filter(Boolean).join(', ')); c.root.classList.toggle('off', m.off);
      c.warn.className = 'mwarns'; c.warn.replaceChildren(...m.warn.map((w) => el('p', { className: 'note bad' }, icon('warn'), w))); gauge(c, 'CPU', m.cpu.pct); gauge(c, 'Memory', mem, m.mem && `${gb(m.mem.usedMb)} of ${gb(m.mem.totalMb)}`); gauge(c, 'GPU', m.gpu?.pct ?? null, m.gpu && [m.gpu.model, m.gpu.memMb !== null && gb(m.gpu.memMb)].filter(Boolean).join(', '));
      c.chart.replaceChildren(...(m.past.length > 1 ? [chart(m.past)] : []));
      c.disks.replaceChildren(...m.disks.map((d) => { const p = d.usedGb / d.totalGb, bar = el('i'); bar.style.transform = `scaleX(${Math.min(1, p)})`; return el('div', { className: tone(Math.round(p * 100)) }, el('span', {}, `Storage ${d.name}`), el('b', {}, `${Math.round(d.totalGb - d.usedGb)} GB free of ${Math.round(d.totalGb)} GB`), el('div', { className: 'bar' }, bar)); }));
      c.acc.replaceChildren(...m.accounts.map((a) => { const x = accounts()[at(a.id)], bar = el('i'), e = el('div', {}, badge(a.id), el('b', {}, x ? who(x.label)[0] : a.id), el('span', {}, share(a.id) ?? ''), el('div', { className: 'bar' }, bar)); bar.style.transform = `scaleX(${Math.min(1, (a.cpu ?? 0) / 100)})`; e.style.setProperty('--c', colour(a.id)); return e; }));
      const here = accounts().filter((a) => a.pc !== m.host && (a.homes ?? []).some((h) => h.pc === m.host && h.on && h.state !== 'signed-out')), stay = accounts().filter((a) => a.pc === m.host && (a.homes ?? []).length > 1), key = JSON.stringify([m.rest, m.off, control(), here.map((a) => [a.id, a.moving]), stay.map((a) => [a.id, a.pinned])]);
      if (c.ownKey !== key) { c.ownKey = key; c.own.replaceChildren(...(!control() || m.off ? [] : [m.rest ? btn('play', 'Give it back to the accounts', () => act('rest', { pc: m.host, on: false })) : btn('pc', 'I want to use this PC', () => act('rest', { pc: m.host, on: true })),
        ...(m.rest ? [] : here.map((a) => btn('swap', a.moving === m.host ? `${who(a.label)[0]} is on its way` : `Bring ${who(a.label)[0]} here`, () => act('move', { account: a.id, pc: m.host })))), ...stay.map((a) => btn(a.pinned ? 'swap' : 'pc', a.pinned ? `Let ${who(a.label)[0]} move by itself` : `Keep ${who(a.label)[0]} here`, () => act('pin', { account: a.id, on: !a.pinned })))])); }
      c.top.replaceChildren(...programs(m.top).map((p) => el('li', {}, badge(p.account) ?? el('i'), el('b', {}, p.name), el('span', {}, p.cpu === null ? '' : `${Math.round(p.cpu)}%`), el('span', {}, p.memMb === null ? '' : gb(p.memMb)))));
    }
  }
  // One line per PC for Home.
  function strip(box) { box.replaceChildren(...list.map((m) => { const mem = m.mem && Math.round((100 * m.mem.usedMb) / m.mem.totalMb); return el('button', { type: 'button', onclick: () => { location.hash = 'machines'; } }, icon('pc'), el('b', {}, pcName(m.host)), ...(m.off ? [el('span', {}, 'Off')] : [['CPU', m.cpu.pct], ['Memory', mem], ['GPU', m.gpu?.pct ?? null]].filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => { const i = el('i'); i.style.transform = `scaleX(${v / 100})`; return el('span', { className: tone(v) }, `${k} ${v}%`, el('div', { className: 'bar' }, i)); }))); })); }
  return { share, strip, take(v) { list = v; show(); }, places(v) { places = v; if (on) where(); }, show(v) { on = v; show(); }, clear() { list = []; places = []; pick = null; $('#workon').hidden = true; cards.clear(); $('#machs').replaceChildren(); $('#mwarn').hidden = true; $('#strip').replaceChildren(); } };
}
